// Admin: encomendas de Parceiros/Revendedores.
//   GET   ?estado=…  → lista com itens e parceiro
//   PATCH { id, estado?, motivo?, envio_previsto?, resposta?, total_cents?, portes_cents?, rastreio? }
//         • estado 'enviada' (1.ª vez) → data_envio = agora; vencimento = envio + prazo
//         • estado 'suspensa' exige motivo
//         • resposta → responde à proposta (pode rever o total) e passa a 'proposta_respondida'
//         • marcar_pago: true → regista o pagamento à mão (ex.: transferência)
//   POST  { acao: 'preparar_fatura', id, nome, tamanho } → URL de upload assinado
//         { acao: 'confirmar_fatura', id, path, nome }   → associa a fatura à encomenda
//         { acao: 'apagar_ficheiro_fatura', path }       → limpa a fatura de uma encomenda apagada
import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { assertAdmin } from '@/lib/assertAdmin';
import { adminDb } from '@/lib/revendedores-server';
import { ESTADOS_ADMIN, ESTADOS_PARCEIRO, vencimentoDesde, prazoLabel, type Mensagem } from '@/lib/revendedores';
import { BUCKET_PARCEIROS, MAX_BYTES_PARCEIROS, nomeSeguro } from '@/lib/parceirosFicheiros';
import { avisoEncomendaParceiro } from '@/lib/loja-email';
import { marcarEncomendaPaga } from '@/lib/revendedores-pagamentos';

const eur = (c: number) => (c / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });

export async function GET(request: Request) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const admin = adminDb();
  const estado = new URL(request.url).searchParams.get('estado');
  let q = admin.from('prod_loja_encomendas')
    .select('*, prod_loja_encomenda_itens(id, nome, cor, quantidade, preco_cents, pvp_cents, notas, personalizacao)')
    .not('revendedor_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(300);
  if (estado) q = q.eq('estado', estado);
  const [{ data, error }, { data: revs }, { data: perfis }] = await Promise.all([
    q,
    admin.from('prod_revendedores').select('user_id, nome_loja, contacto, faturacao, morada, nif'),
    admin.from('prod_perfis').select('id, email').eq('tipo_utilizador', 'revendedor'),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const nomes: Record<string, string> = {};
  for (const p of perfis ?? []) nomes[p.id] = p.email;
  const contactos: Record<string, unknown> = {};
  for (const r of revs ?? []) {
    if (r.nome_loja) nomes[r.user_id] = r.nome_loja;
    contactos[r.user_id] = { ...(r.contacto ?? {}), _fat: faturacaoResolvida(r) };
  }
  return NextResponse.json({ encomendas: data ?? [], nomes, contactos });
}

async function carregar(admin: ReturnType<typeof adminDb>, id: string) {
  const { data } = await admin.from('prod_loja_encomendas')
    .select('id, numero, estado, revendedor_id, prazo_pagamento, data_envio, mensagens, total_cents, portes_cents, fatura_path')
    .eq('id', id).not('revendedor_id', 'is', null).maybeSingle();
  if (!data) return null;
  const { data: u } = await admin.auth.admin.getUserById(data.revendedor_id);
  return { ...data, email: u?.user?.email ?? null };
}

export async function PATCH(request: Request) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const admin = adminDb();
  const b = await request.json().catch(() => ({}));
  const enc = await carregar(admin, String(b.id ?? ''));
  if (!enc) return NextResponse.json({ error: 'Encomenda não encontrada.' }, { status: 404 });

  if (b.marcar_pago === true) {
    const ok = await marcarEncomendaPaga(admin, enc.id, 'manual');
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Já estava marcada como paga.' }, { status: 400 });
  }

  const agora = new Date();
  const patch: Record<string, unknown> = {};
  const avisos: string[] = [];
  let titulo = '';

  // ── Resposta a uma proposta ──
  if (typeof b.resposta === 'string' && b.resposta.trim()) {
    if (!['proposta', 'proposta_respondida'].includes(enc.estado)) return NextResponse.json({ error: 'Esta encomenda não está em proposta.' }, { status: 400 });
    const novoTotal = b.total_cents != null && b.total_cents !== '' ? Math.max(0, Math.round(Number(b.total_cents))) : null;
    const msg: Mensagem = { de: 'pp3d', texto: b.resposta.trim().slice(0, 3000), em: agora.toISOString(), total_cents: novoTotal ?? enc.total_cents };
    patch.mensagens = [...(Array.isArray(enc.mensagens) ? enc.mensagens : []), msg];
    patch.estado = 'proposta_respondida';
    if (novoTotal != null) patch.total_cents = novoTotal;
    titulo = 'A pp3d respondeu à tua proposta';
    avisos.push(msg.texto, `Total proposto: ${eur(novoTotal ?? enc.total_cents)}. Aceita ou pede nova revisão no teu painel.`);
  }

  // ── Mudança de estado ──
  if (typeof b.estado === 'string' && b.estado && b.estado !== enc.estado) {
    if (!(ESTADOS_ADMIN as readonly string[]).includes(b.estado)) return NextResponse.json({ error: 'Estado inválido.' }, { status: 400 });
    const motivo = typeof b.motivo === 'string' ? b.motivo.trim().slice(0, 1000) : '';
    if (b.estado === 'suspensa' && !motivo) return NextResponse.json({ error: 'Indica o motivo da suspensão.' }, { status: 400 });
    patch.estado = b.estado;
    patch.estado_motivo = ['suspensa', 'cancelada'].includes(b.estado) ? (motivo || null) : null;
    if (b.estado === 'enviada' && !enc.data_envio) {
      patch.data_envio = agora.toISOString();
      patch.data_vencimento = vencimentoDesde(enc.prazo_pagamento, agora);
    }
    titulo = `Encomenda ${ESTADOS_PARCEIRO[b.estado].label.toLowerCase()}`;
    avisos.unshift(`Estado: ${ESTADOS_PARCEIRO[b.estado].label}.${motivo ? `\nMotivo: ${motivo}` : ''}`);
    if (patch.data_vencimento) avisos.push(`Pagamento a ${prazoLabel(enc.prazo_pagamento)} — vence a ${new Date(patch.data_vencimento as string).toLocaleDateString('pt-PT')}.`);
  } else if (typeof b.motivo === 'string' && ['suspensa', 'cancelada'].includes(enc.estado)) {
    patch.estado_motivo = b.motivo.trim().slice(0, 1000) || null;
  }

  // ── Prazo estimado até ao envio ──
  if ('envio_previsto' in b) {
    const d = b.envio_previsto ? String(b.envio_previsto).slice(0, 10) : null;
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return NextResponse.json({ error: 'Data de envio inválida.' }, { status: 400 });
    patch.envio_previsto = d;
    if (d) avisos.push(`Envio previsto: ${new Date(d).toLocaleDateString('pt-PT')}.`);
    if (!titulo && d) titulo = 'Data prevista de envio';
  }

  // ── Rastreio / totais (opcional) ──
  if (b.rastreio && typeof b.rastreio === 'object') {
    patch.codigo_rastreio = b.rastreio.codigo || null;
    patch.transportadora = b.rastreio.transportadora || null;
    patch.url_rastreio = b.rastreio.url || null;
    if (b.rastreio.codigo) avisos.push(`Rastreio: ${b.rastreio.transportadora ? `${b.rastreio.transportadora} ` : ''}${b.rastreio.codigo}${b.rastreio.url ? `\n${b.rastreio.url}` : ''}`);
  }
  if (!b.resposta && b.total_cents != null && b.total_cents !== '') patch.total_cents = Math.max(0, Math.round(Number(b.total_cents)));
  if (b.portes_cents != null && b.portes_cents !== '') patch.portes_cents = Math.max(0, Math.round(Number(b.portes_cents)));

  if (!Object.keys(patch).length) return NextResponse.json({ ok: true });
  if (patch.estado) patch.estado_atualizado_em = agora.toISOString();
  const { error } = await admin.from('prod_loja_encomendas').update(patch).eq('id', enc.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (enc.email && titulo && b.avisar !== false) {
    await avisoEncomendaParceiro({ para: enc.email, numero: enc.numero, titulo, texto: avisos.join('\n\n') });
  }
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const admin = adminDb();
  const b = await request.json().catch(() => ({}));

  // Ficheiro de fatura de uma encomenda já apagada (limpeza do storage)
  if (b.acao === 'apagar_ficheiro_fatura') {
    const path = String(b.path ?? '');
    if (!path.startsWith('faturas/') || path.includes('..')) return NextResponse.json({ error: 'Caminho inválido.' }, { status: 400 });
    const encId = path.split('/')[1];
    const { data: ainda } = await admin.from('prod_loja_encomendas').select('id').eq('id', encId).maybeSingle();
    if (ainda) return NextResponse.json({ error: 'A encomenda ainda existe.' }, { status: 400 });
    await admin.storage.from(BUCKET_PARCEIROS).remove([path]);
    return NextResponse.json({ ok: true });
  }

  const enc = await carregar(admin, String(b.id ?? ''));
  if (!enc) return NextResponse.json({ error: 'Encomenda não encontrada.' }, { status: 404 });
  const nome = String(b.nome ?? '').trim().slice(0, 200);

  if (b.acao === 'preparar_fatura') {
    if (!/\.(pdf|png|jpe?g|xml)$/i.test(nome)) return NextResponse.json({ error: 'A fatura deve ser PDF (ou imagem/XML).' }, { status: 400 });
    if (Number(b.tamanho) > MAX_BYTES_PARCEIROS) return NextResponse.json({ error: 'Máximo 50 MB.' }, { status: 400 });
    const path = `faturas/${enc.id}/${randomUUID()}-${nomeSeguro(nome)}`;
    const { data, error } = await admin.storage.from(BUCKET_PARCEIROS).createSignedUploadUrl(path);
    if (error || !data) return NextResponse.json({ error: 'Não foi possível preparar o envio.' }, { status: 500 });
    return NextResponse.json({ bucket: BUCKET_PARCEIROS, path, token: data.token });
  }

  if (b.acao === 'confirmar_fatura') {
    const path = String(b.path ?? '');
    if (!path.startsWith(`faturas/${enc.id}/`) || path.includes('..')) return NextResponse.json({ error: 'Caminho inválido.' }, { status: 400 });
    if (enc.fatura_path && enc.fatura_path !== path) await admin.storage.from(BUCKET_PARCEIROS).remove([enc.fatura_path]);
    const patch: Record<string, unknown> = { fatura_path: path, fatura_nome: nome || 'fatura.pdf' };
    // Ao carregar a fatura, avança para "faturada" se ainda estava no início do processo
    if (['submetida', 'rececionada'].includes(enc.estado)) { patch.estado = 'faturada'; patch.estado_atualizado_em = new Date().toISOString(); }
    const { error } = await admin.from('prod_loja_encomendas').update(patch).eq('id', enc.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (enc.email) {
      await avisoEncomendaParceiro({ para: enc.email, numero: enc.numero, titulo: 'Fatura disponível', texto: 'A fatura da tua encomenda já está disponível para descarregar no teu painel.' });
    }
    return NextResponse.json({ ok: true, estado: patch.estado ?? enc.estado });
  }

  return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
}

/** Morada de faturação efetiva do parceiro (resolve "igual à de entrega / do contacto"). */
function faturacaoResolvida(r: any) {
  const f = r.faturacao ?? { usar: 'envio' };
  const base = f.usar === 'outra' ? f
    : f.usar === 'contacto' ? { nome: r.contacto?.nome, morada: r.contacto?.morada, codigo_postal: r.contacto?.codigo_postal, cidade: r.contacto?.cidade }
    : { nome: r.morada?.nome, morada: r.morada?.morada, codigo_postal: r.morada?.codigo_postal, cidade: r.morada?.cidade };
  return { usar: f.usar ?? 'envio', nome: r.nome_loja || base.nome || '', morada: base.morada ?? '', codigo_postal: base.codigo_postal ?? '', cidade: base.cidade ?? '', nif: r.nif ?? '' };
}
