// Liga/desliga a marca "Made by PP3D" nas costas das peças de um design (só admin).
// prod_designs.marca_pp3d = { ativo, ficheiros } — "ficheiros": quais levam a marca, p.ex.
// "tampa*, corpo*" (vazio = todos). Aplicada no download pelo backend (lib/marca.js).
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

export async function POST(request: Request) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const { design_id, ativo, ficheiros } = await request.json();
  if (!design_id || typeof ativo !== 'boolean') {
    return NextResponse.json({ error: 'design_id e ativo são obrigatórios.' }, { status: 400 });
  }
  const valor = { ativo, ficheiros: typeof ficheiros === 'string' ? ficheiros.slice(0, 200) : '' };
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { error } = await admin.from('prod_designs').update({ marca_pp3d: valor }).eq('id', design_id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
