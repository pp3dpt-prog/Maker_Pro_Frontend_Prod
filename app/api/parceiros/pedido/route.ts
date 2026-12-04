// Encomenda de um Parceiro/Revendedor.
// Recalcula tudo no servidor (desconto do parceiro, código, portes) — nunca confia no browser.
//   • Pronto pagamento → encomenda 'pendente' + sessão Stripe (o webhook 'loja' marca como paga).
//   • A prazo (15/30/45/60 dias) → encomenda 'confirmado' com data de vencimento.
import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { contextoRevendedor, catalogoParceiro, portesParceiro, validarCodigo } from '@/lib/revendedores-server';
import { calcularPedido, dataVencimento, prazoLabel, PRAZOS, type Prazo } from '@/lib/revendedores';
import { notificarAdminEncomenda, confirmarClienteEncomenda } from '@/lib/loja-email';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

type ItemReq = { produto_id: string; variante_id?: string | null; quantidade?: number; notas?: string };

export async function POST(request: Request) {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { admin, rev } = ctx;

  const body = await request.json().catch(() => ({}));
  const itensReq: ItemReq[] = Array.isArray(body.itens) ? body.itens.slice(0, 200) : [];
  const prazo = String(body.prazo ?? '') as Prazo;
  const notasPedido = typeof body.notas === 'string' ? body.notas.trim().slice(0, 2000) : '';
  const nif = typeof body.nif === 'string' ? body.nif.trim().slice(0, 20) : (rev.nif ?? '');
  const m = body.morada ?? {};
  const morada = {
    nome: String(m.nome ?? '').trim().slice(0, 120),
    morada: String(m.morada ?? '').trim().slice(0, 250),
    codigo_postal: String(m.codigo_postal ?? '').trim().slice(0, 20),
    cidade: String(m.cidade ?? '').trim().slice(0, 80),
    telefone: String(m.telefone ?? '').trim().slice(0, 30),
  };

  if (!(PRAZOS as readonly string[]).includes(prazo) || !rev.pagamentos.includes(prazo)) {
    return NextResponse.json({ error: 'Escolhe uma forma de pagamento disponível para a tua conta.' }, { status: 400 });
  }
  if (!morada.nome || !morada.morada || !morada.codigo_postal || !morada.cidade) {
    return NextResponse.json({ error: 'Preenche a morada de envio (nome, morada, código postal e cidade).' }, { status: 400 });
  }

  // ── Linhas com preços do servidor ──
  const catalogo = await catalogoParceiro(admin, rev.user_id);
  const linhas = [];
  for (const it of itensReq) {
    const p = catalogo.find(x => x.id === it.produto_id);
    if (!p) continue;
    const v = it.variante_id ? p.variantes.find(x => x.id === it.variante_id) ?? null : null;
    if (it.variante_id && !v) continue;
    const qtd = Math.min(1000, Math.max(1, Math.floor(Number(it.quantidade) || 1)));
    linhas.push({ p, v, qtd, notas: typeof it.notas === 'string' ? it.notas.trim().slice(0, 1000) : '' });
  }
  if (!linhas.length) return NextResponse.json({ error: 'O pedido não tem peças válidas.' }, { status: 400 });

  // ── Código (opcional) ──
  const codigoReq = typeof body.codigo === 'string' ? body.codigo.trim().toUpperCase() : '';
  let codigo = null;
  if (codigoReq) {
    codigo = await validarCodigo(admin, codigoReq, rev.user_id);
    if (!codigo) return NextResponse.json({ error: 'Código inválido, expirado ou esgotado.' }, { status: 400 });
  }

  const portes = await portesParceiro(admin);
  const resumo = calcularPedido(
    linhas.map(l => ({ produto_id: l.p.id, pvp_cents: l.v?.pvp_cents ?? l.p.pvp_cents, quantidade: l.qtd })),
    rev.desconto_percent, codigo, prazo, portes,
  );

  // Consumir um uso do código de forma atómica
  if (codigo) {
    const { data: ok } = await admin.rpc('usar_codigo_parceiro', { p_id: codigo.id });
    if (!ok) return NextResponse.json({ error: 'Este código acabou de esgotar.' }, { status: 400 });
  }

  const pronto = prazo === 'pronto';
  const semPagar = resumo.total_cents === 0;
  const estado = pronto && !semPagar ? 'pendente' : 'confirmado';

  const { data: enc, error: encErr } = await admin.from('prod_loja_encomendas').insert({
    user_id: rev.user_id,
    revendedor_id: rev.user_id,
    estado,
    entrega: 'envio',
    total_cents: resumo.total_cents,
    portes_cents: resumo.portes_cents,
    metodo_pagamento: pronto ? 'stripe' : `prazo_${prazo}`,
    prazo_pagamento: prazo,
    data_vencimento: dataVencimento(prazo),
    pvp_total_cents: resumo.pvp_total_cents,
    morada_envio: morada,
    nif: nif || null,
    notas: notasPedido || null,
    codigo_usado: codigo?.codigo ?? null,
    desconto_cents: resumo.desconto_codigo_cents,
  }).select('id, numero').single();
  if (encErr || !enc) {
    console.error('[parceiros/pedido] erro encomenda:', encErr);
    return NextResponse.json({ error: 'Não foi possível criar a encomenda.' }, { status: 500 });
  }

  const { error: itErr } = await admin.from('prod_loja_encomenda_itens').insert(linhas.map((l, i) => ({
    encomenda_id: enc.id,
    produto_id: l.p.id,
    variante_id: l.v?.id ?? null,
    nome: `${l.p.codigo} · ${l.p.nome}`,
    cor: l.v?.label ?? null,
    preco_cents: resumo.linhas[i].unit_cents,
    pvp_cents: l.v?.pvp_cents ?? l.p.pvp_cents,
    quantidade: l.qtd,
    notas: l.notas || null,
    personalizacao: l.notas ? { params: { Notas: l.notas } } : null,
  })));
  if (itErr) console.error('[parceiros/pedido] erro itens:', itErr);

  const clienteNome = rev.nome_loja || morada.nome;
  const itensEmail = linhas.map((l, i) => ({
    nome: `${l.p.codigo} · ${l.p.nome}`, quantidade: l.qtd, label: l.v?.label ?? null,
    preco_cents: resumo.linhas[i].unit_cents,
    personalizacao: l.notas ? { params: { Notas: l.notas } } : null,
  }));

  // ── A prazo (ou nada a pagar): fica registada e notifica ──
  if (!pronto || semPagar) {
    await notificarAdminEncomenda({
      numero: enc.numero, tipo: 'revendedor', entrega: 'envio',
      clienteEmail: rev.email, clienteNome, telefone: morada.telefone || null, morada,
      codigo: codigo?.codigo ?? null, descontoCents: resumo.desconto_codigo_cents,
      pagamentoTxt: `${prazoLabel(prazo)}${notasPedido ? ` · Notas: ${notasPedido}` : ''}`,
      totalCents: resumo.total_cents, itens: itensEmail,
    });
    await confirmarClienteEncomenda({ numero: enc.numero, tipo: 'revendedor', clienteEmail: rev.email, clienteNome, totalCents: resumo.total_cents, itens: itensEmail });
    return NextResponse.json({ ok: true, tipo: 'prazo', numero: enc.numero });
  }

  // ── Pronto pagamento: Stripe ──
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://pp3d.pt';
  const line_items: Stripe.Checkout.SessionCreateParams.LineItem[] = linhas
    .map((l, i) => ({ l, unit: resumo.linhas[i].unit_cents }))
    .filter(x => x.unit > 0)
    .map(({ l, unit }) => ({
      price_data: { currency: 'eur', unit_amount: unit, product_data: { name: `${l.p.codigo} · ${l.p.nome}${l.v ? ` (${l.v.label})` : ''}` } },
      quantity: l.qtd,
    }));
  if (resumo.portes_cents > 0) {
    line_items.push({ price_data: { currency: 'eur', unit_amount: resumo.portes_cents, product_data: { name: 'Portes de envio' } }, quantity: 1 });
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      line_items,
      customer_email: rev.email,
      client_reference_id: rev.user_id,
      metadata: { tipo: 'loja', encomenda_id: enc.id, user_id: rev.user_id, nome_completo: clienteNome, nif: nif || '', codigo: codigo?.codigo ?? '' },
      success_url: `${siteUrl}/checkout-loja/sucesso?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl}/dashboard?tab=parceiro`,
      locale: 'pt',
    });
    await admin.from('prod_loja_encomendas').update({ payment_ref: session.id }).eq('id', enc.id);
    return NextResponse.json({ ok: true, tipo: 'pagamento', numero: enc.numero, url: session.url });
  } catch (e) {
    console.error('[parceiros/pedido] stripe:', e);
    return NextResponse.json({ error: `A encomenda nº ${enc.numero} foi criada, mas não foi possível abrir o pagamento. Contacta a pp3d.` }, { status: 502 });
  }
}
