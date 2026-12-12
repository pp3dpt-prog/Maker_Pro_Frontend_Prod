// Inquérito público (sem conta): GET mostra o contexto, POST guarda as respostas (uma só vez).
import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { MOTIVOS, NOME_MARCA, SITUACAO_LABEL, type Situacao } from '@/lib/inqueritos';
import { COMO_CONHECEU, PROCURAVA, RESOLVEU, labelComoConheceu, labelDe } from '@/lib/inqueritos-config';
import { emailAdmin, REMETENTE_GERAL, type Marca } from '@/lib/remetentes';

const db = () => createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!UUID.test(token)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const { data } = await db().from('prod_inqueritos')
    .select('marca, situacao, nome, assunto, respondido_em, pedido:prod_pedidos_orcamento(preco_estimado)').eq('token', token).maybeSingle();
  if (!data) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json({
    marca: data.marca,
    situacao: data.situacao,
    primeiro_nome: (data.nome ?? '').trim().split(/\s+/)[0] || null,
    assunto: data.assunto,
    respondido: !!data.respondido_em,
    motivos: MOTIVOS[data.marca as Marca],
    como_conheceu: COMO_CONHECEU,
    procurava: data.marca === 'pptronica' ? PROCURAVA : [],
    resolveu: data.marca === 'pptronica' ? RESOLVEU : [],
    preco_orcamento: (data.pedido as { preco_estimado?: number | null } | null)?.preco_estimado ?? null,
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!UUID.test(token)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const body = await req.json().catch(() => null) as {
    motivos?: string[]; comentario?: string; o_que_faria_avancar?: string; avaliacao?: number; aceita_contacto?: boolean; como_conheceu?: string; como_conheceu_outro?: string;
    preco_justo?: number | string; encontrou_mais_barato?: boolean | null; preco_concorrencia?: number | string; onde_concorrencia?: string; procurava?: string; resolveu?: string;
  } | null;
  if (!body) return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 });

  const admin = db();
  const { data: inq } = await admin.from('prod_inqueritos')
    .select('id, marca, situacao, nome, email, telefone, assunto, pedido_id, respondido_em').eq('token', token).maybeSingle();
  if (!inq) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  if (inq.respondido_em) return NextResponse.json({ error: 'already_answered' }, { status: 409 });

  const validos = new Set(MOTIVOS[inq.marca as Marca].map(m => m.id));
  const motivos = Array.isArray(body.motivos) ? [...new Set(body.motivos.filter(m => validos.has(m)))] : [];
  const comentario = body.comentario?.trim().slice(0, 1500) || null;
  const avancar = body.o_que_faria_avancar?.trim().slice(0, 1000) || null;
  const avaliacao = Number.isInteger(body.avaliacao) && body.avaliacao! >= 1 && body.avaliacao! <= 5 ? body.avaliacao! : null;
  const comoConheceu = COMO_CONHECEU.some(c => c.id === body.como_conheceu) ? body.como_conheceu! : null;
  const comoOutro = comoConheceu === 'outro' ? body.como_conheceu_outro?.trim().slice(0, 200) || null : null;
  const euros = (v: unknown) => {
    const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
    return Number.isFinite(n) && n >= 0 && n <= 100000 ? Math.round(n * 100) / 100 : null;
  };
  const precoJusto = euros(body.preco_justo);
  const maisBarato = typeof body.encontrou_mais_barato === 'boolean' ? body.encontrou_mais_barato : null;
  const precoConc = maisBarato ? euros(body.preco_concorrencia) : null;
  const ondeConc = maisBarato ? body.onde_concorrencia?.trim().slice(0, 200) || null : null;
  const procurava = PROCURAVA.some(x => x.id === body.procurava) ? body.procurava! : null;
  const resolveu = RESOLVEU.some(x => x.id === body.resolveu) ? body.resolveu! : null;
  if (!motivos.length && !comentario && !avancar && !avaliacao && !comoConheceu && precoJusto == null && maisBarato == null && !procurava && !resolveu) {
    return NextResponse.json({ error: 'Responda pelo menos a uma pergunta.' }, { status: 400 });
  }

  const { error } = await admin.from('prod_inqueritos').update({
    motivos, comentario, o_que_faria_avancar: avancar, avaliacao,
    como_conheceu: comoConheceu, como_conheceu_outro: comoOutro,
    procurava, resolveu,
    preco_justo: precoJusto, encontrou_mais_barato: maisBarato, preco_concorrencia: precoConc, onde_concorrencia: ondeConc,
    aceita_contacto: !!body.aceita_contacto, respondido_em: new Date().toISOString(),
  }).eq('id', inq.id).is('respondido_em', null);
  if (error) return NextResponse.json({ error: 'Erro ao guardar. Tente novamente.' }, { status: 500 });

  // Aviso ao admin (não bloqueia a resposta ao cliente)
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
    const labels = MOTIVOS[inq.marca as Marca].filter(m => motivos.includes(m.id)).map(m => m.label);
    const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://pp3d.pt';
    try {
      await new Resend(key).emails.send({
        from: REMETENTE_GERAL(), to: emailAdmin(),
        subject: `📝 Inquérito ${NOME_MARCA[inq.marca as Marca]} respondido — ${inq.nome ?? 'cliente'}`,
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;line-height:1.6">
          <h2 style="margin:0 0 8px">Inquérito respondido</h2>
          <p style="margin:0 0 12px;color:#64748b">${esc(inq.nome ?? 'Cliente')} · ${SITUACAO_LABEL[inq.situacao as Situacao]}${inq.assunto ? ' · ' + esc(inq.assunto) : ''}</p>
          ${procurava ? `<p style="margin:0 0 8px"><strong>Procurava:</strong> ${esc(labelDe(PROCURAVA, procurava) ?? '')}</p>` : ''}
          ${resolveu ? `<p style="margin:0 0 8px"><strong>Conseguiu resolver:</strong> ${esc(labelDe(RESOLVEU, resolveu) ?? '')}</p>` : ''}
          ${labels.length ? `<p style="margin:0 0 8px"><strong>${inq.marca === 'pptronica' ? 'Porque não continuou' : 'Motivos'}:</strong> ${labels.map(esc).join(', ')}</p>` : ''}
          ${avaliacao ? `<p style="margin:0 0 8px"><strong>Atendimento:</strong> ${'★'.repeat(avaliacao)}${'☆'.repeat(5 - avaliacao)}</p>` : ''}
          ${avancar ? `<p style="margin:0 0 8px"><strong>O que o faria avançar:</strong> ${esc(avancar)}</p>` : ''}
          ${precoJusto != null ? `<p style="margin:0 0 8px"><strong>Preço que acharia justo:</strong> ${precoJusto.toFixed(2)} €</p>` : ''}
          ${maisBarato != null ? `<p style="margin:0 0 8px"><strong>Encontrou mais barato:</strong> ${maisBarato ? 'Sim' + (precoConc != null ? ` — ${precoConc.toFixed(2)} €` : '') + (ondeConc ? ` (${esc(ondeConc)})` : '') : 'Não'}</p>` : ''}
          ${comoConheceu ? `<p style="margin:0 0 8px"><strong>Como nos conheceu:</strong> ${esc(labelComoConheceu(comoConheceu, comoOutro) ?? '')}</p>` : ''}
          ${comentario ? `<p style="margin:0 0 8px"><strong>Comentário:</strong> ${esc(comentario)}</p>` : ''}
          <p style="margin:0 0 16px"><strong>Aceita ser contactado:</strong> ${body.aceita_contacto ? 'Sim' + (inq.email || inq.telefone ? ` (${esc([inq.email, inq.telefone].filter(Boolean).join(' · '))})` : '') : 'Não'}</p>
          <p style="margin:0"><a href="${site}/admin/inqueritos" style="color:#2563eb">Ver todos os inquéritos</a></p>
        </div>`,
      });
    } catch (e) { console.error('[inquerito] aviso admin:', e); }
  }

  return NextResponse.json({ ok: true });
}
