// Pré-visualização do HTML de uma edição (admin), para o iframe do painel.
import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { assertAdmin } from '@/lib/assertAdmin';
import { renderHtml } from '@/lib/newsletter';

export async function GET(req: NextRequest) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: ed } = await admin.from('prod_newsletter_edicoes').select('*').eq('id', req.nextUrl.searchParams.get('id') ?? '').maybeSingle();
  if (!ed) return new NextResponse('Edição não encontrada.', { status: 404 });
  return new NextResponse(renderHtml({ assunto: ed.assunto, preheader: ed.preheader, secoes: ed.secoes }), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
