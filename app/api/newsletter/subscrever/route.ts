// Subscrição da newsletter de makers (público), com double opt-in: envia um email com link de confirmação.
import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { randomUUID } from 'crypto';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { SITE } from '@/lib/newsletter';
import { remetente } from '@/lib/remetentes';

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  if (b.website) return NextResponse.json({ ok: true }); // armadilha para bots (campo escondido)
  const email = String(b.email ?? '').trim().toLowerCase();
  const nome = String(b.nome ?? '').trim().slice(0, 80) || null;
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 200) return NextResponse.json({ error: 'Email inválido.' }, { status: 400 });
  if (b.consentimento !== true) return NextResponse.json({ error: 'Tens de aceitar receber a newsletter.' }, { status: 400 });

  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: existente } = await admin.from('prod_newsletter_subscritores').select('id, estado, created_at')
    .eq('lista', 'makers').ilike('email', email).maybeSingle();
  if (existente?.estado === 'ativo') return NextResponse.json({ ok: true, jaAtivo: true });

  const token = randomUUID();
  const agora = new Date().toISOString();
  const dados = { email, nome, lista: 'makers', estado: 'pendente', token, origem: 'formulario', consentimento_em: agora, cancelado_em: null };
  const { error } = existente
    ? await admin.from('prod_newsletter_subscritores').update(dados).eq('id', existente.id)
    : await admin.from('prod_newsletter_subscritores').insert(dados);
  if (error) return NextResponse.json({ error: 'Não foi possível registar a subscrição.' }, { status: 500 });

  if (process.env.RESEND_API_KEY) {
    const { from, replyTo } = remetente('pp3d');
    const link = `${SITE}/api/newsletter/confirmar?t=${token}`;
    const { error: e } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: from.replace(/^[^<]*</, 'PP3D Makers <'), to: email, replyTo,
      subject: 'Confirma a tua subscrição da newsletter PP3D Makers',
      html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;background:#080c10;border-radius:14px;padding:28px;color:#cbd5e1">
        <h1 style="color:#f1f5f9;font-size:20px;margin:0 0 12px">Falta só um clique 👋</h1>
        <p style="font-size:15px;line-height:1.6">Pediste para receber a newsletter semanal da PP3D para makers: novidades, modelos paramétricos, filamentos, notícias de impressão 3D e dicas de manutenção.</p>
        <p style="text-align:center;margin:24px 0"><a href="${link}" style="background:#2563eb;color:#fff;padding:12px 26px;border-radius:10px;font-weight:700;text-decoration:none">Confirmar subscrição</a></p>
        <p style="font-size:12px;color:#64748b">Se não foste tu, ignora este email — sem confirmação não recebes nada.</p></div>`,
    });
    if (e) return NextResponse.json({ error: 'Não foi possível enviar o email de confirmação.' }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
