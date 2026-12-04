// Teste de email (admin): mostra os remetentes configurados e envia um email de teste de cada um
// para o email do admin, para confirmar que o Resend aceita o domínio.
import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { REMETENTE_GERAL, remetenteReparacoes, temDominioProprio, emailAdmin, responderPara } from '@/lib/remetentes';

export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
  const adminEnv = process.env.ADMIN_EMAIL;
  if (!(adminEnv && user.email === adminEnv)) {
    const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data } = await admin.from('prod_perfis').select('role').eq('id', user.id).maybeSingle();
    if (data?.role !== 'admin') return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const key = process.env.RESEND_API_KEY;
  const para = emailAdmin();
  const remetentes = [
    { uso: 'PP3D (loja, orçamentos, campanhas PP3D)', from: REMETENTE_GERAL(), replyTo: responderPara('pp3d'), env: process.env.RESEND_FROM_EMAIL ? 'RESEND_FROM_EMAIL' : '(por omissão)' },
    { uso: 'PPtronica (reparações, campanhas PPtronica)', from: remetenteReparacoes(), replyTo: responderPara('pptronica'), env: process.env.RESEND_FROM_PPTRONICA ? 'RESEND_FROM_PPTRONICA' : '(derivado do geral)' },
  ];
  if (!key) return NextResponse.json({ para, resultados: remetentes.map(r => ({ ...r, dominioProprio: temDominioProprio(r.from), ok: false, erro: 'Falta RESEND_API_KEY.' })) });

  const resend = new Resend(key);
  const resultados = [];
  for (const r of remetentes) {
    const { error } = await resend.emails.send({
      from: r.from, to: para, replyTo: r.replyTo,
      subject: `Teste de email pp3d — ${r.uso}`,
      html: `<p>Teste do remetente <strong>${r.from.replace(/</g, '&lt;')}</strong> (${r.uso}).</p><p>Se recebeste isto, este remetente está a funcionar. Ao responder, a resposta vai para <strong>${r.replyTo}</strong>.</p>`,
    });
    resultados.push({ ...r, dominioProprio: temDominioProprio(r.from), ok: !error, erro: error?.message ?? null });
  }
  return NextResponse.json({ para, resultados });
}
