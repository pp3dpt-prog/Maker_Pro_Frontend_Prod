// Encomenda ou pedido de proposta de um Parceiro/Revendedor.
// Recalcula tudo no servidor (desconto do parceiro, código, portes) — nunca confia no browser.
//   acao 'encomendar':
//     • pronto pagamento → 'pendente'; o painel abre logo o pagamento (MB WAY, Multibanco ou cartão)
//     • a prazo (15/30/45/60 dias) → 'submetida'; o prazo conta a partir do envio
//   acao 'proposta' (com mensagem): → 'proposta'; a pp3d responde no admin
//   rascunho_id (opcional): o rascunho é apagado quando o pedido fica registado
import { NextResponse } from 'next/server';
import { contextoRevendedor, catalogoParceiro, portesParceiro, validarCodigo } from '@/lib/revendedores-server';
import { calcularPedido, prazoLabel, PRAZOS, type Prazo, type Mensagem } from '@/lib/revendedores';
import { notificarAdminEncomenda, confirmarClienteEncomenda } from '@/lib/loja-email';

type ItemReq = { produto_id: string; variante_id?: string | null; quantidade?: number; notas?: string; textos?: string[] };

// Personalização guardada na linha: textos por unidade (lista) + notas; "params" é o que os emails mostram
function personalizacaoLinha(l: { p: { texto_label: string }; textos: string[]; notas: string }) {
  if (!l.textos.length && !l.notas) return null;
  const params: Record<string, string> = {};
  if (l.textos.length) params[`${l.p.texto_label}s (${l.textos.length})`] = l.textos.join(' · ');
  if (l.notas) params.Notas = l.notas;
  return { ...(l.textos.length ? { textos: l.textos, texto_label: l.p.texto_label } : {}), params };
}

export async function POST(request: Request) {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { admin, rev } = ctx;

  const body = await request.json().catch(() => ({}));
  const proposta = body.acao === 'proposta';
  const mensagem = typeof body.mensagem === 'string' ? body.mensagem.trim().slice(0, 3000) : '';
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

  if (proposta && !mensagem) return NextResponse.json({ error: 'Escreve o que pretendes na proposta (revisão de preço, dúvida…).' }, { status: 400 });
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
    let qtd = Math.min(1000, Math.max(1, Math.floor(Number(it.quantidade) || 1)));
    // Produtos com texto por unidade (ex.: nomes): a quantidade é o número de textos
    let textos: string[] = [];
    if (p.textos_por_unidade) {
      textos = (Array.isArray(it.textos) ? it.textos : []).map(x => String(x ?? '').trim()).filter(Boolean).slice(0, 1000);
      if (!textos.length) return NextResponse.json({ error: `Indica pelo menos um ${p.texto_label.toLowerCase()} para "${p.nome}".` }, { status: 400 });
      const longo = p.texto_max ? textos.find(x => x.length > p.texto_max!) : undefined;
      if (longo) return NextResponse.json({ error: `"${longo}" tem mais de ${p.texto_max} caracteres (${p.nome}).` }, { status: 400 });
      qtd = textos.length;
    }
    linhas.push({ p, v, qtd, textos, notas: typeof it.notas === 'string' ? it.notas.trim().slice(0, 1000) : '' });
  }
  if (!linhas.length) return NextResponse.json({ error: 'O pedido não tem peças válidas.' }, { status: 400 });

  // ── Código (opcional) — numa proposta só é consumido quando o parceiro aceitar ──
  const codigoReq = typeof body.codigo === 'string' ? body.codigo.trim().toUpperCase() : '';
  let codigo = null;
  if (codigoReq) {
    codigo = await validarCodigo(admin, codigoReq, rev.user_id);
    if (!codigo) return NextResponse.json({ error: 'Código inválido, expirado ou esgotado.' }, { status: 400 });
  }

  const portes = await portesParceiro(admin);
  const resumo = calcularPedido(
    linhas.map(l => ({ produto_id: l.p.id, pvp_cents: l.v?.pvp_cents ?? l.p.pvp_cents, quantidade: l.qtd, parceiro_cents: l.p.preco_parceiro_cents })),
    rev.desconto_percent, codigo, prazo, portes,
  );

  if (codigo && !proposta) {
    const { data: ok } = await admin.rpc('usar_codigo_parceiro', { p_id: codigo.id });
    if (!ok) return NextResponse.json({ error: 'Este código acabou de esgotar.' }, { status: 400 });
  }

  const pronto = prazo === 'pronto';
  const semPagar = resumo.total_cents === 0;
  const estado = proposta ? 'proposta' : pronto && !semPagar ? 'pendente' : 'submetida';
  const agora = new Date().toISOString();
  const mensagens: Mensagem[] = proposta ? [{ de: 'parceiro', texto: mensagem, em: agora }] : [];

  const { data: enc, error: encErr } = await admin.from('prod_loja_encomendas').insert({
    user_id: rev.user_id,
    revendedor_id: rev.user_id,
    estado,
    estado_atualizado_em: agora,
    entrega: 'envio',
    total_cents: resumo.total_cents,
    portes_cents: resumo.portes_cents,
    metodo_pagamento: pronto ? 'stripe' : `prazo_${prazo}`,
    prazo_pagamento: prazo,
    pvp_total_cents: resumo.pvp_total_cents,
    morada_envio: morada,
    nif: nif || null,
    notas: notasPedido || null,
    codigo_usado: codigo?.codigo ?? null,
    desconto_cents: resumo.desconto_codigo_cents,
    mensagens,
    pago_em: !proposta && semPagar ? agora : null,
  }).select('id, numero').single();
  if (encErr || !enc) {
    console.error('[parceiros/pedido] erro encomenda:', encErr);
    return NextResponse.json({ error: 'Não foi possível registar o pedido.' }, { status: 500 });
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
    personalizacao: personalizacaoLinha(l),
  })));
  if (itErr) console.error('[parceiros/pedido] erro itens:', itErr);

  // Rascunho usado → apagar
  if (typeof body.rascunho_id === 'string' && body.rascunho_id) {
    await admin.from('prod_parceiros_rascunhos').delete().eq('id', body.rascunho_id).eq('user_id', rev.user_id);
  }

  const clienteNome = rev.nome_loja || morada.nome;
  const itensEmail = linhas.map((l, i) => ({
    nome: `${l.p.codigo} · ${l.p.nome}`, quantidade: l.qtd, label: l.v?.label ?? null,
    preco_cents: resumo.linhas[i].unit_cents,
    personalizacao: personalizacaoLinha(l),
  }));

  // ── Proposta / a prazo / nada a pagar: fica registada e notifica ──
  if (proposta || !pronto || semPagar) {
    await notificarAdminEncomenda({
      numero: enc.numero, tipo: 'revendedor', entrega: 'envio',
      clienteEmail: rev.email, clienteNome, telefone: morada.telefone || null, morada,
      codigo: codigo?.codigo ?? null, descontoCents: resumo.desconto_codigo_cents,
      pagamentoTxt: proposta
        ? `PEDIDO DE PROPOSTA (${prazoLabel(prazo)}) — ${mensagem}`
        : `${prazoLabel(prazo)}${notasPedido ? ` · Notas: ${notasPedido}` : ''}`,
      totalCents: resumo.total_cents, itens: itensEmail,
    });
    if (!proposta) {
      await confirmarClienteEncomenda({ numero: enc.numero, tipo: 'revendedor', clienteEmail: rev.email, clienteNome, totalCents: resumo.total_cents, itens: itensEmail });
    }
    return NextResponse.json({ ok: true, tipo: proposta ? 'proposta' : 'prazo', numero: enc.numero });
  }

  // ── Pronto pagamento: o painel mostra a escolha MB WAY / Multibanco / cartão ──
  return NextResponse.json({ ok: true, tipo: 'pagar', numero: enc.numero, encomenda_id: enc.id, total_cents: resumo.total_cents });
}
