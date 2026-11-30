// Diagnóstico do envio de email (só admin): envia um email de teste com as variáveis
// de produção e devolve a resposta do Resend tal como vem, incluindo o erro.
import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  const { data: perfil } = await supabase.from('prod_perfis').select('role').eq('id', user.id).maybeSingle();
  if (perfil?.role !== 'admin') return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });

  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || 'PP3D <onboarding@resend.dev>';
  const to = process.env.PEDIDOS_ADMIN_EMAIL || 'pp3d.pt@gmail.com';
  const config = {
    temChave: Boolean(key),
    // Só o início da chave, para confirmar que é uma chave do Resend (re_...), nunca a chave inteira.
    inicioChave: key ? `${key.slice(0, 3)}…` : null,
    from,
    to,
  };
  if (!key) return NextResponse.json({ ok: false, config, erro: 'RESEND_API_KEY em falta' });

  const resend = new Resend(key);
  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: 'Teste de envio — pp3d.pt',
    html: '<p>Se recebeste isto, o envio de emails do pp3d.pt está a funcionar.</p>',
  });
  return NextResponse.json({ ok: !error, config, resposta: data, erro: error });
}
