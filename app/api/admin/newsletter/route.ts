// Newsletter de makers (admin): rascunhos, edição, envio às listas escolhidas e subscritores.
import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { assertAdmin } from '@/lib/assertAdmin';
import { destinatarios, gerarEdicao, renderHtml, SITE, assinatura, LISTAS, type Destino, type Edicao } from '@/lib/newsletter';
import { remetente, emailAdmin, temDominioProprio } from '@/lib/remetentes';

export const runtime = 'nodejs';
export const maxDuration = 300;

const db = () => createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

export async function GET() {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const admin = db();
  const [{ data: edicoes }, { data: subs }, contas, subscritores] = await Promise.all([
    admin.from('prod_newsletter_edicoes').select('*').eq('lista', 'makers').neq('estado', 'descartada').order('created_at', { ascending: false }).limit(30),
    admin.from('prod_newsletter_subscritores').select('id, email, nome, estado, origem, created_at, confirmado_em, cancelado_em').eq('lista', 'makers').order('created_at', { ascending: false }).limit(500),
    destinatarios(admin, ['contas']),
    destinatarios(admin, ['subscritores']),
  ]);
  return NextResponse.json({
    edicoes: edicoes ?? [], subscritores: subs ?? [],
    contagens: { contas: contas.length, subscritores: subscritores.length, ambas: new Set([...contas, ...subscritores]).size },
    listas: LISTAS,
  });
}

export async function POST(req: NextRequest) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const admin = db();
  const b = await req.json().catch(() => ({}));

  if (b.acao === 'gerar') {
    const r = await gerarEdicao(admin, { forcar: true });
    return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: 502 });
  }

  const { data: ed } = b.id ? await admin.from('prod_newsletter_edicoes').select('*').eq('id', b.id).maybeSingle() : { data: null };
  if (!ed) return NextResponse.json({ error: 'Edição não encontrada.' }, { status: 404 });

  if (b.acao === 'guardar') {
    if (ed.estado !== 'rascunho') return NextResponse.json({ error: 'Esta edição já foi enviada.' }, { status: 400 });
    const { error } = await admin.from('prod_newsletter_edicoes').update({
      assunto: String(b.assunto ?? ed.assunto).slice(0, 120), preheader: String(b.preheader ?? ed.preheader ?? '').slice(0, 200),
      secoes: Array.isArray(b.secoes) ? b.secoes : ed.secoes,
    }).eq('id', ed.id);
    return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
  }

  if (b.acao === 'descartar') {
    await admin.from('prod_newsletter_edicoes').update({ estado: 'descartada' }).eq('id', ed.id).eq('estado', 'rascunho');
    return NextResponse.json({ ok: true });
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) return NextResponse.json({ error: 'Falta RESEND_API_KEY.' }, { status: 500 });
  const resend = new Resend(key);
  const { from: fromGeral, replyTo } = remetente('pp3d');
  const from = fromGeral.replace(/^[^<]*</, 'PP3D Makers <');
  const edicao: Edicao = { assunto: ed.assunto, preheader: ed.preheader, secoes: ed.secoes };

  if (b.acao === 'teste') {
    const para = emailAdmin();
    const { error } = await resend.emails.send({ from, to: para, replyTo, subject: `[TESTE] ${ed.assunto}`, html: renderHtml(edicao, para) });
    return error ? NextResponse.json({ error: error.message }, { status: 502 }) : NextResponse.json({ ok: true, para });
  }

  if (b.acao === 'enviar') {
    if (ed.estado !== 'rascunho') return NextResponse.json({ error: 'Esta edição já foi enviada.' }, { status: 400 });
    if (!temDominioProprio(from)) return NextResponse.json({ error: 'O remetente usa resend.dev: configura um endereço @pp3d.pt antes de enviar.' }, { status: 400 });
    const destinos = (Array.isArray(b.destinos) ? b.destinos : []).filter((d: string) => d in LISTAS) as Destino[];
    if (!destinos.length) return NextResponse.json({ error: 'Escolhe pelo menos uma lista.' }, { status: 400 });
    const emails = await destinatarios(admin, destinos);
    if (!emails.length) return NextResponse.json({ error: 'Não há destinatários nessas listas.' }, { status: 400 });

    // Marca como enviada antes de enviar (impede envio duplicado com dois cliques)
    const { data: marcada } = await admin.from('prod_newsletter_edicoes')
      .update({ estado: 'enviada', destinos, enviada_em: new Date().toISOString() }).eq('id', ed.id).eq('estado', 'rascunho').select('id');
    if (!marcada?.length) return NextResponse.json({ error: 'Esta edição já foi enviada.' }, { status: 409 });

    let enviados = 0; const erros: string[] = [];
    for (let i = 0; i < emails.length; i += 100) {
      const lote = emails.slice(i, i + 100).map(email => {
        const unsub = `${SITE}/api/newsletter/cancelar?e=${encodeURIComponent(email)}&t=${assinatura(email)}`;
        return {
          from, to: email, replyTo, subject: ed.assunto, html: renderHtml(edicao, email),
          headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        };
      });
      const { error } = await resend.batch.send(lote);
      if (error) erros.push(error.message); else enviados += lote.length;
    }
    await admin.from('prod_newsletter_edicoes').update({ enviados }).eq('id', ed.id);
    if (!enviados) {
      await admin.from('prod_newsletter_edicoes').update({ estado: 'rascunho', enviada_em: null, destinos: null }).eq('id', ed.id);
      return NextResponse.json({ error: `Nenhum email enviado: ${erros[0] ?? 'erro desconhecido'}` }, { status: 502 });
    }
    return NextResponse.json({ ok: true, enviados, total: emails.length, erros });
  }

  return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const id = req.nextUrl.searchParams.get('subscritor');
  if (!id) return NextResponse.json({ error: 'Falta o subscritor.' }, { status: 400 });
  const { error } = await db().from('prod_newsletter_subscritores').delete().eq('id', id);
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
}
