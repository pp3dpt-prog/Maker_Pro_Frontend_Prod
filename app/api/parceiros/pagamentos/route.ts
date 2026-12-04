// Pagar uma encomenda de parceiro (pronto pagamento ou, nas a prazo, quando quiser).
//   POST { encomenda_id, metodo: 'mbway' | 'multibanco' | 'cartao', telefone? }
//     mbway      → pedido na app MB WAY; devolve { pagamento_id, expira_em } (o painel pergunta o estado)
//     multibanco → { entidade, referencia, valor_cents, expira_em }
//     cartao     → { url } do Stripe
//   GET ?id=pagamento_id → { estado } (verifica no IfThenPay se ainda estiver pendente)
import { NextResponse } from 'next/server';
import { contextoRevendedor, sessaoPagamentoParceiro } from '@/lib/revendedores-server';
import { criarPagamentoMbway, criarReferenciaMultibanco, verificarPagamento } from '@/lib/revendedores-pagamentos';

const NAO_PAGAVEL = ['proposta', 'proposta_respondida', 'cancelada'];

export async function POST(request: Request) {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { admin, rev } = ctx;
  const b = await request.json().catch(() => ({}));

  const { data: enc } = await admin.from('prod_loja_encomendas')
    .select('id, numero, estado, total_cents, portes_cents, pago_em, nif, codigo_usado, prod_loja_encomenda_itens(nome, cor, quantidade, preco_cents)')
    .eq('id', b.encomenda_id).eq('revendedor_id', rev.user_id).maybeSingle();
  if (!enc) return NextResponse.json({ error: 'Encomenda não encontrada.' }, { status: 404 });
  if (enc.pago_em) return NextResponse.json({ error: 'Esta encomenda já está paga.' }, { status: 400 });
  if (NAO_PAGAVEL.includes(enc.estado) || enc.total_cents <= 0) return NextResponse.json({ error: 'Esta encomenda não pode ser paga agora.' }, { status: 400 });

  try {
    if (b.metodo === 'mbway') {
      const p = await criarPagamentoMbway(admin, enc, String(b.telefone ?? ''), rev.email);
      return NextResponse.json({ metodo: 'mbway', pagamento_id: p.id, expira_em: p.expira_em });
    }
    if (b.metodo === 'multibanco') {
      const r = await criarReferenciaMultibanco(admin, enc);
      return NextResponse.json({ metodo: 'multibanco', pagamento_id: r.id, entidade: r.entidade, referencia: r.referencia, valor_cents: r.valor_cents, expira_em: r.expira_em });
    }
    if (b.metodo === 'cartao') {
      const itens = (enc.prod_loja_encomenda_itens ?? []) as { nome: string; cor: string | null; quantidade: number; preco_cents: number | null }[];
      // Se o total foi revisto numa proposta e já não bate com as linhas, cobra-se o total numa linha só
      const soma = itens.reduce((a, i) => a + (i.preco_cents ?? 0) * i.quantidade, 0) + (enc.portes_cents ?? 0);
      const bate = soma === enc.total_cents;
      const s = await sessaoPagamentoParceiro({
        encomendaId: enc.id, email: rev.email, userId: rev.user_id, nome: rev.nome_loja || rev.email, nif: enc.nif, codigo: enc.codigo_usado,
        itens: bate
          ? itens.map(i => ({ nome: `${i.nome}${i.cor ? ` (${i.cor})` : ''}`, unit_cents: i.preco_cents ?? 0, quantidade: i.quantidade }))
          : [{ nome: `Encomenda de parceiro nº ${enc.numero}`, unit_cents: enc.total_cents, quantidade: 1 }],
        portes_cents: bate ? (enc.portes_cents ?? 0) : 0,
      });
      await admin.from('prod_loja_encomendas').update({ payment_ref: s.id }).eq('id', enc.id);
      return NextResponse.json({ metodo: 'cartao', url: s.url });
    }
    return NextResponse.json({ error: 'Escolhe MB WAY, Multibanco ou cartão.' }, { status: 400 });
  } catch (e: any) {
    console.error('[parceiros/pagamentos]', e);
    return NextResponse.json({ error: e?.message || 'Não foi possível iniciar o pagamento.' }, { status: 502 });
  }
}

export async function GET(request: Request) {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const { data: pag } = await ctx.admin.from('prod_parceiros_pagamentos')
    .select('*, prod_loja_encomendas!inner(revendedor_id)').eq('id', id).maybeSingle();
  if (!pag || (pag as any).prod_loja_encomendas?.revendedor_id !== ctx.rev.user_id) {
    return NextResponse.json({ error: 'Pagamento não encontrado.' }, { status: 404 });
  }
  // Multibanco: não consulta o IfThenPay a cada pedido (o cron e o callback tratam disso)
  const estado = pag.metodo === 'mbway' ? await verificarPagamento(ctx.admin, pag) : pag.estado;
  return NextResponse.json({ estado });
}
