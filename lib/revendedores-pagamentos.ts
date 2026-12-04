// Pagamentos de encomendas de Parceiros/Revendedores (só servidor).
//  • MB WAY e referência Multibanco via IfThenPay (IFTHENPAY_API_TOKEN, como no resto do site)
//  • Cartão via Stripe (sessaoPagamentoParceiro em revendedores-server)
// A confirmação chega por três caminhos — todos acabam em marcarEncomendaPaga() (idempotente):
//  1. callback do IfThenPay (/api/ifthenpay/callback), se estiver ativado pelo suporte
//  2. o painel do parceiro a perguntar o estado do MB WAY enquanto ele confirma na app
//  3. o cron diário (/api/cron/parceiros-lembretes), que verifica pagamentos pendentes
import type { SupabaseClient } from '@supabase/supabase-js';
import { avisoEncomendaParceiro } from '@/lib/loja-email';

export type MetodoPago = 'mbway' | 'multibanco' | 'cartao' | 'manual';
export const METODO_LABEL: Record<string, string> = { mbway: 'MB WAY', multibanco: 'Referência Multibanco', cartao: 'Cartão', manual: 'Confirmado pela pp3d' };

async function ifthenpay() {
  const authToken = process.env.IFTHENPAY_API_TOKEN;
  if (!authToken) throw new Error('Pagamentos MB WAY/Multibanco ainda não estão configurados.');
  // @ts-ignore — SDK sem tipos
  const { createClient } = await import('@ifthenpay/js-sdk');
  return createClient({ authToken });
}

/** Id para o IfThenPay: máximo 15 caracteres, único. */
function novoOrderId(numero: number) {
  return `P${numero}T${Date.now().toString(36)}`.slice(0, 15);
}

const valorTxt = (cents: number) => (cents / 100).toFixed(2);

export async function criarPagamentoMbway(admin: SupabaseClient, enc: { id: string; numero: number; total_cents: number }, telefone: string, email: string) {
  const tel = telefone.replace(/\D/g, '').replace(/^351/, '');
  if (!/^9\d{8}$/.test(tel)) throw new Error('Número de telemóvel inválido (9 dígitos, começa por 9).');
  const orderId = novoOrderId(enc.numero);
  const client = await ifthenpay();
  const p = await client.mbway.createPayment({ orderId, amount: valorTxt(enc.total_cents), mobileNumber: `351#${tel}`, email });
  const { data, error } = await admin.from('prod_parceiros_pagamentos').insert({
    encomenda_id: enc.id, metodo: 'mbway', order_id: orderId, valor_cents: enc.total_cents,
    telefone: tel, transaction_id: p.transactionId ?? null, expira_em: p.expiresAt ?? new Date(Date.now() + 4 * 60_000).toISOString(),
  }).select('id, expira_em').single();
  if (error || !data) throw new Error('Não foi possível registar o pagamento.');
  return { id: data.id, expira_em: data.expira_em };
}

export async function criarReferenciaMultibanco(admin: SupabaseClient, enc: { id: string; numero: number; total_cents: number }) {
  // Reaproveita uma referência pendente do mesmo valor (evita gerar várias)
  const { data: existente } = await admin.from('prod_parceiros_pagamentos')
    .select('id, entidade, referencia, valor_cents, expira_em')
    .eq('encomenda_id', enc.id).eq('metodo', 'multibanco').eq('estado', 'pendente').eq('valor_cents', enc.total_cents)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (existente && (!existente.expira_em || new Date(existente.expira_em) > new Date())) return existente;

  const orderId = novoOrderId(enc.numero);
  const client = await ifthenpay();
  const p = await client.multibanco.createPayment({ orderId, amount: valorTxt(enc.total_cents) });
  const { data, error } = await admin.from('prod_parceiros_pagamentos').insert({
    encomenda_id: enc.id, metodo: 'multibanco', order_id: orderId, valor_cents: enc.total_cents,
    transaction_id: p.transactionId ?? null, entidade: String(p.entity), referencia: String(p.reference), expira_em: p.expiresAt ?? null,
  }).select('id, entidade, referencia, valor_cents, expira_em').single();
  if (error || !data) throw new Error('Não foi possível registar a referência.');
  return data;
}

type Pag = { id: string; encomenda_id: string; metodo: string; order_id: string; valor_cents: number; estado: string; transaction_id: string | null; referencia: string | null; expira_em: string | null; created_at: string };

/** Pagamentos IfThenPay recebidos nos últimos dias (backoffice key) — para confirmar referências MB sem callback. */
async function pagamentosRecebidos(dias = 30): Promise<any[]> {
  const boKey = process.env.IFTHENPAY_BACKOFFICE_KEY;
  if (!boKey) return [];
  const fmt = (d: Date) => {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };
  try {
    const res = await fetch('https://api.ifthenpay.com/v2/payments/read', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boKey, dateStart: fmt(new Date(Date.now() - dias * 86_400_000)), dateEnd: fmt(new Date(Date.now() + 86_400_000)) }),
    });
    const data = await res.json().catch(() => null);
    return Array.isArray(data) ? data : (data?.payments ?? data?.Data ?? []);
  } catch (e) {
    console.error('[revendedores-pagamentos] v2/payments/read', e);
    return [];
  }
}

function coincide(recebido: any, pag: Pag) {
  const campos = [recebido.orderId, recebido.OrderId, recebido.id, recebido.Id, recebido.requestId, recebido.RequestId]
    .filter(Boolean).map(String);
  if (campos.includes(pag.order_id)) return true;
  // Referência MB: a referência é única por pagamento
  const ref = String(recebido.reference ?? recebido.Reference ?? recebido.referencia ?? '').replace(/\s/g, '');
  return !!pag.referencia && ref === pag.referencia.replace(/\s/g, '');
}

/** Consulta o estado de um pagamento pendente e, se pago, marca a encomenda. Devolve o estado final. */
export async function verificarPagamento(admin: SupabaseClient, pag: Pag, recebidos?: any[]): Promise<string> {
  if (pag.estado !== 'pendente') return pag.estado;

  if (pag.metodo === 'mbway' && pag.transaction_id) {
    try {
      const client = await ifthenpay();
      const st = await client.mbway.getStatus({ transactionId: pag.transaction_id });
      const code = String(st?.status ?? '');
      if (code === '000') { await pagamentoConfirmado(admin, pag, 'mbway'); return 'pago'; }
      if (['020', '101', '122'].includes(code)) {
        await admin.from('prod_parceiros_pagamentos').update({ estado: code === '101' ? 'expirado' : 'falhado' }).eq('id', pag.id);
        return code === '101' ? 'expirado' : 'falhado';
      }
    } catch (e) { console.error('[revendedores-pagamentos] mbway status', e); }
    // Pedido MB WAY sem resposta muito depois de expirar → expirado
    if (pag.expira_em && Date.now() - new Date(pag.expira_em).getTime() > 30 * 60_000) {
      await admin.from('prod_parceiros_pagamentos').update({ estado: 'expirado' }).eq('id', pag.id);
      return 'expirado';
    }
    return 'pendente';
  }

  const lista = recebidos ?? await pagamentosRecebidos();
  if (lista.some(r => coincide(r, pag))) { await pagamentoConfirmado(admin, pag, pag.metodo as MetodoPago); return 'pago'; }
  if (pag.expira_em && new Date(pag.expira_em).getTime() < Date.now()) {
    await admin.from('prod_parceiros_pagamentos').update({ estado: 'expirado' }).eq('id', pag.id);
    return 'expirado';
  }
  return 'pendente';
}

/** Verifica todos os pagamentos pendentes (cron). */
export async function verificarPendentes(admin: SupabaseClient) {
  const { data } = await admin.from('prod_parceiros_pagamentos').select('*').eq('estado', 'pendente')
    .gte('created_at', new Date(Date.now() - 45 * 86_400_000).toISOString());
  const pend = (data ?? []) as Pag[];
  const recebidos = pend.some(p => p.metodo === 'multibanco') ? await pagamentosRecebidos(45) : [];
  let pagos = 0;
  for (const p of pend) if ((await verificarPagamento(admin, p, recebidos)) === 'pago') pagos++;
  return { verificados: pend.length, pagos };
}

/** Callback do IfThenPay: confirma pelo order_id. Devolve true se era um pagamento de parceiro. */
export async function callbackParceiro(admin: SupabaseClient, orderId: string, amount: string | null, metodo: string): Promise<boolean> {
  const { data: pag } = await admin.from('prod_parceiros_pagamentos').select('*').eq('order_id', orderId).maybeSingle();
  if (!pag) return false;
  if (amount && Math.round(Number(amount.replace(',', '.')) * 100) !== pag.valor_cents) {
    console.warn('[revendedores-pagamentos] callback com valor diferente', orderId, amount);
    return true;
  }
  await pagamentoConfirmado(admin, pag as Pag, /mbway/i.test(metodo) ? 'mbway' : pag.metodo as MetodoPago);
  return true;
}

async function pagamentoConfirmado(admin: SupabaseClient, pag: Pag, metodo: MetodoPago) {
  const agora = new Date().toISOString();
  await admin.from('prod_parceiros_pagamentos').update({ estado: 'pago', pago_em: agora }).eq('id', pag.id).eq('estado', 'pendente');
  await marcarEncomendaPaga(admin, pag.encomenda_id, metodo, pag.order_id);
}

/**
 * Marca uma encomenda de parceiro como paga (idempotente).
 * 'pendente' (pronto pagamento à espera) passa a 'submetida' e desconta o stock; avisa a pp3d e o parceiro.
 */
export async function marcarEncomendaPaga(admin: SupabaseClient, encomendaId: string, metodo: MetodoPago, ref?: string | null) {
  const { data: enc } = await admin.from('prod_loja_encomendas')
    .select('id, numero, estado, pago_em, total_cents, revendedor_id').eq('id', encomendaId).maybeSingle();
  if (!enc || !enc.revendedor_id || enc.pago_em) return false;

  const agora = new Date().toISOString();
  const patch: Record<string, unknown> = { pago_em: agora, metodo_pago: metodo };
  if (ref) patch.payment_ref = ref;
  const eraPendente = enc.estado === 'pendente';
  if (eraPendente) { patch.estado = 'submetida'; patch.estado_atualizado_em = agora; }
  const { data: ok } = await admin.from('prod_loja_encomendas').update(patch).eq('id', enc.id).is('pago_em', null).select('id');
  if (!ok?.length) return false; // outra confirmação chegou primeiro

  // Outras tentativas pendentes desta encomenda deixam de valer
  await admin.from('prod_parceiros_pagamentos').update({ estado: 'expirado' }).eq('encomenda_id', enc.id).eq('estado', 'pendente');

  if (eraPendente) {
    const { data: itens } = await admin.from('prod_loja_encomenda_itens').select('produto_id, variante_id, quantidade').eq('encomenda_id', enc.id);
    for (const it of itens ?? []) {
      if (it.variante_id) {
        const { data: v } = await admin.from('prod_loja_variantes').select('stock').eq('id', it.variante_id).single();
        if (v) await admin.from('prod_loja_variantes').update({ stock: Math.max(0, (v.stock ?? 0) - it.quantidade) }).eq('id', it.variante_id);
      } else if (it.produto_id) {
        const { data: p } = await admin.from('prod_loja_produtos').select('stock').eq('id', it.produto_id).single();
        if (p) await admin.from('prod_loja_produtos').update({ stock: Math.max(0, (p.stock ?? 0) - it.quantidade) }).eq('id', it.produto_id);
      }
    }
  }

  const valor = (enc.total_cents / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
  const [{ data: u }, { data: rev }] = await Promise.all([
    admin.auth.admin.getUserById(enc.revendedor_id),
    admin.from('prod_revendedores').select('nome_loja').eq('user_id', enc.revendedor_id).maybeSingle(),
  ]);
  const nome = rev?.nome_loja || u?.user?.email || 'Parceiro';
  await avisoEncomendaParceiro({ para: 'admin', numero: enc.numero, titulo: `💶 Pagamento recebido — ${nome}`, texto: `${valor} por ${METODO_LABEL[metodo]}.` });
  if (u?.user?.email && metodo !== 'manual') {
    await avisoEncomendaParceiro({ para: u.user.email, numero: enc.numero, titulo: 'Pagamento recebido', texto: `Recebemos ${valor} por ${METODO_LABEL[metodo]}. Obrigado!` });
  }
  return true;
}
