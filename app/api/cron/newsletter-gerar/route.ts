// Gera o rascunho semanal da newsletter de makers e avisa o admin por email.
// Vercel Cron (vercel.json): segundas às 07:00 UTC, com 'Authorization: Bearer <CRON_SECRET>'.
// Idempotente: se já houver rascunho desta semana, não gera outro.
import { createClient as createAdmin } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { gerarEdicao, SITE } from '@/lib/newsletter';
import { REMETENTE_GERAL, emailAdmin } from '@/lib/remetentes';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const secret = req.headers.get('x-cron-secret') ?? req.nextUrl.searchParams.get('secret');
  const ok = secret === process.env.CRON_SECRET || req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`;
  if (!ok) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const r = await gerarEdicao(admin);
  if (!r.ok) {
    console.error('[cron/newsletter-gerar]', r.error);
    return NextResponse.json(r, { status: 500 });
  }
  if (!r.existente && process.env.RESEND_API_KEY) {
    const { data: ed } = await admin.from('prod_newsletter_edicoes').select('assunto').eq('id', r.id).single();
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: REMETENTE_GERAL(), to: emailAdmin(),
      subject: `📰 Newsletter pronta para rever: ${ed?.assunto ?? ''}`,
      html: `<p>O rascunho da newsletter de makers desta semana está pronto.</p>
             <p><strong>${String(ed?.assunto ?? '').replace(/</g, '&lt;')}</strong></p>
             <p><a href="${SITE}/admin/newsletter">Rever e enviar em pp3d.pt/admin/newsletter</a></p>`,
    }).catch(() => {});
  }
  return NextResponse.json(r);
}
