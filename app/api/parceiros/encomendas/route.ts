// As encomendas do Parceiro/Revendedor autenticado.
//   GET  → lista com itens, estado, mensagens, envio previsto, vencimento e se tem fatura
//   POST { id, acao: 'aceitar' | 'responder' | 'recusar' | 'pagar', mensagem? }
import { NextResponse } from 'next/server';
import { contextoRevendedor, sessaoPagamentoParceiro, validarCodigo } from '@/lib/revendedores-server';
import { prazoLabel, type Mensagem } from '@/lib/revendedores';
import { avisoEncomendaParceiro } from '@/lib/loja-email';

const CAMPOS = 'id, numero, created_at, estado, estado_motivo, estado_atualizado_em, total_cents, portes_cents, pvp_total_cents, desconto_cents, codigo_usado, prazo_pagamento, data_vencimento, envio_previsto, data_envio, pago_em, fatura_nome, notas, mensagens, codigo_rastreio, transportadora, url_rastreio, morada_envio, nif';

export async function GET() {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { data, error } = await ctx.admin.from('prod_loja_encomendas')
    .select(`${CAMPOS}, prod_loja_encomenda_itens(id, nome, cor, quantidade, preco_cents, pvp_cents, notas)`)
    .eq('revendedor_id', ctx.rev.user_id)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) return NextResponse.json({ error: 'Não foi possível carregar as encomendas.' }, { status: 500 });
  return NextResponse.json({ encomendas: data ?? [] });
}

export async function POST(request: Request) {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { admin, rev } = ctx;
  const body = await request.json().catch(() => ({}));
  const mensagem = typeof body.mensagem === 'string' ? body.mensagem.trim().slice(0, 3000) : '';

  const { data: enc } = await admin.from('prod_loja_encomendas')
    .select('id, numero, estado, total_cents, portes_cents, prazo_pagamento, codigo_usado, mensagens, nif, prod_loja_encomenda_itens(nome, cor, quantidade, preco_cents)')
    .eq('id', body.id).eq('revendedor_id', rev.user_id).maybeSingle();
  if (!enc) return NextResponse.json({ error: 'Encomenda não encontrada.' }, { status: 404 });

  const agora = new Date().toISOString();
  const msgs: Mensagem[] = Array.isArray(enc.mensagens) ? enc.mensagens : [];
  const nome = rev.nome_loja || rev.email;
  const upd = (patch: Record<string, unknown>) =>
    admin.from('prod_loja_encomendas').update({ ...patch, estado_atualizado_em: agora }).eq('id', enc.id);

  // ── Responder / pedir nova revisão ──
  if (body.acao === 'responder') {
    if (!['proposta', 'proposta_respondida'].includes(enc.estado)) return NextResponse.json({ error: 'Esta encomenda já não está em proposta.' }, { status: 400 });
    if (!mensagem) return NextResponse.json({ error: 'Escreve a tua mensagem.' }, { status: 400 });
    await upd({ estado: 'proposta', mensagens: [...msgs, { de: 'parceiro', texto: mensagem, em: agora }] });
    await avisoEncomendaParceiro({ para: 'admin', numero: enc.numero, titulo: `${nome} respondeu à proposta`, texto: mensagem, replyTo: rev.email });
    return NextResponse.json({ ok: true });
  }

  // ── Recusar proposta ──
  if (body.acao === 'recusar') {
    if (!['proposta', 'proposta_respondida'].includes(enc.estado)) return NextResponse.json({ error: 'Só podes recusar uma proposta.' }, { status: 400 });
    const nova = mensagem ? [...msgs, { de: 'parceiro' as const, texto: mensagem, em: agora }] : msgs;
    await upd({ estado: 'cancelada', estado_motivo: 'Proposta recusada pelo parceiro', mensagens: nova });
    await avisoEncomendaParceiro({ para: 'admin', numero: enc.numero, titulo: `${nome} recusou a proposta`, texto: mensagem || '(sem mensagem)', replyTo: rev.email });
    return NextResponse.json({ ok: true });
  }

  const itens = (enc.prod_loja_encomenda_itens ?? []) as { nome: string; cor: string | null; quantidade: number; preco_cents: number | null }[];
  const pronto = enc.prazo_pagamento === 'pronto';

  async function abrirPagamento() {
    // O total pode ter sido revisto pela pp3d: se não bater com as linhas, cobra-se o total numa linha só.
    const somaLinhas = itens.reduce((a, i) => a + (i.preco_cents ?? 0) * i.quantidade, 0) + (enc!.portes_cents ?? 0);
    const linhas = somaLinhas === enc!.total_cents
      ? itens.map(i => ({ nome: `${i.nome}${i.cor ? ` (${i.cor})` : ''}`, unit_cents: i.preco_cents ?? 0, quantidade: i.quantidade }))
      : [{ nome: `Encomenda de parceiro nº ${enc!.numero} (conforme proposta)`, unit_cents: enc!.total_cents, quantidade: 1 }];
    const s = await sessaoPagamentoParceiro({
      encomendaId: enc!.id, email: rev.email, userId: rev.user_id, nome, nif: enc!.nif, codigo: enc!.codigo_usado,
      itens: linhas, portes_cents: somaLinhas === enc!.total_cents ? (enc!.portes_cents ?? 0) : 0,
    });
    await admin.from('prod_loja_encomendas').update({ payment_ref: s.id }).eq('id', enc!.id);
    return s.url;
  }

  // ── Aceitar proposta ──
  if (body.acao === 'aceitar') {
    if (enc.estado !== 'proposta_respondida') return NextResponse.json({ error: 'A pp3d ainda não respondeu a esta proposta.' }, { status: 400 });
    if (enc.codigo_usado) {
      const c = await validarCodigo(admin, enc.codigo_usado, rev.user_id);
      if (c) await admin.rpc('usar_codigo_parceiro', { p_id: c.id });
    }
    const pagarJa = pronto && enc.total_cents > 0;
    await upd({ estado: pagarJa ? 'pendente' : 'submetida', pago_em: pronto && !pagarJa ? agora : null, mensagens: [...msgs, { de: 'parceiro', texto: 'Proposta aceite.', em: agora }] });
    await avisoEncomendaParceiro({ para: 'admin', numero: enc.numero, titulo: `${nome} aceitou a proposta`, texto: `Pagamento: ${prazoLabel(enc.prazo_pagamento)}${pagarJa ? ' (a pagar agora)' : ''}.`, replyTo: rev.email });
    if (pagarJa) {
      try { return NextResponse.json({ ok: true, url: await abrirPagamento() }); }
      catch (e) { console.error('[parceiros/encomendas] stripe', e); return NextResponse.json({ error: 'Proposta aceite, mas não foi possível abrir o pagamento. Tenta "Pagar agora".' }, { status: 502 }); }
    }
    return NextResponse.json({ ok: true });
  }

  // ── Tentar pagar de novo (pronto pagamento) ──
  if (body.acao === 'pagar') {
    if (enc.estado !== 'pendente' || !pronto) return NextResponse.json({ error: 'Esta encomenda não está a aguardar pagamento.' }, { status: 400 });
    try { return NextResponse.json({ ok: true, url: await abrirPagamento() }); }
    catch (e) { console.error('[parceiros/encomendas] stripe', e); return NextResponse.json({ error: 'Não foi possível abrir o pagamento.' }, { status: 502 }); }
  }

  return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
}
