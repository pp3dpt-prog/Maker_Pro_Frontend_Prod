// Cancelar a subscrição: link assinado (e + t). POST = um clique (cabeçalho List-Unsubscribe dos clientes
// de email e botão da página /newsletter/cancelar). Serve também para makers com conta.
import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { assinatura } from '@/lib/newsletter';

export async function POST(req: NextRequest) {
  const email = (req.nextUrl.searchParams.get('e') ?? '').trim().toLowerCase();
  const t = req.nextUrl.searchParams.get('t') ?? '';
  if (!email || t !== assinatura(email)) return NextResponse.json({ error: 'Link inválido.' }, { status: 400 });

  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const agora = new Date().toISOString();
  const { data: existente } = await admin.from('prod_newsletter_subscritores').select('id').eq('lista', 'makers').ilike('email', email).maybeSingle();
  const { error } = existente
    ? await admin.from('prod_newsletter_subscritores').update({ estado: 'cancelado', cancelado_em: agora }).eq('id', existente.id)
    : await admin.from('prod_newsletter_subscritores').insert({ email, lista: 'makers', estado: 'cancelado', origem: 'conta', cancelado_em: agora });
  return error ? NextResponse.json({ error: 'Não foi possível cancelar.' }, { status: 500 }) : NextResponse.json({ ok: true });
}
