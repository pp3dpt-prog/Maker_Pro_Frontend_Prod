// Diz ao botão de download se pode mostrar a opção da marca "Made by PP3D":
// só para o admin e só nos designs com marca_pp3d.ativo. (O backend volta a verificar.)
import { createClient as createAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

async function assertAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, status: 401, error: 'Não autenticado.' };

  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail && user.email?.toLowerCase().trim() === adminEmail.toLowerCase().trim()) {
    return { ok: true as const };
  }
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: perfil } = await admin.from('prod_perfis').select('role').eq('id', user.id).maybeSingle();
  if (perfil?.role === 'admin') return { ok: true as const };
  return { ok: false as const, status: 403, error: 'Sem permissão.' };
}

export async function GET(request: Request) {
  const designId = new URL(request.url).searchParams.get('design_id');
  if (!designId) return NextResponse.json({ disponivel: false });
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ disponivel: false });
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data } = await admin.from('prod_designs').select('marca_pp3d').eq('id', designId).maybeSingle();
  return NextResponse.json({ disponivel: !!data?.marca_pp3d?.ativo, ficheiros: data?.marca_pp3d?.ficheiros ?? '' });
}
