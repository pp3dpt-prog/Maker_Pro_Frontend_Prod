// Verificação de admin para as rotas /api/admin (sessão + ADMIN_EMAIL ou role = 'admin').
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdmin, type SupabaseClient } from '@supabase/supabase-js';

export async function exigirAdmin(): Promise<{ admin: SupabaseClient; userId: string; erro?: undefined } | { erro: NextResponse }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { erro: NextResponse.json({ error: 'Não autenticado.' }, { status: 401 }) };
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!(adminEmail && user.email === adminEmail)) {
    const { data } = await admin.from('prod_perfis').select('role').eq('id', user.id).maybeSingle();
    if (data?.role !== 'admin') return { erro: NextResponse.json({ error: 'Acesso negado.' }, { status: 403 }) };
  }
  return { admin, userId: user.id };
}
