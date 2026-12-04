// Confirmação da subscrição (link do email de double opt-in).
import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { SITE } from '@/lib/newsletter';

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('t') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(token)) return NextResponse.redirect(`${SITE}/newsletter?erro=link`);
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data } = await admin.from('prod_newsletter_subscritores')
    .update({ estado: 'ativo', confirmado_em: new Date().toISOString() })
    .eq('token', token).in('estado', ['pendente', 'ativo']).select('id');
  return NextResponse.redirect(`${SITE}/newsletter?${data?.length ? 'confirmado=1' : 'erro=link'}`);
}
