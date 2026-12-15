import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdmin } from '@supabase/supabase-js';

async function isAdmin(supabaseUrl: string, serviceKey: string, userId: string): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL;
  // Check ADMIN_EMAIL env shortcut first (resolved via session user)
  // We'll check role in DB
  const admin = createAdmin(supabaseUrl, serviceKey);
  const { data } = await admin
    .from('prod_perfis')
    .select('role')
    .eq('id', userId)
    .maybeSingle();
  return data?.role === 'admin';
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  // Allow if ADMIN_EMAIL matches or role = 'admin'
  const adminEmail = process.env.ADMIN_EMAIL;
  const emailMatch = adminEmail && user.email === adminEmail;
  if (!emailMatch) {
    const ok = await isAdmin(supabaseUrl, serviceKey, user.id);
    if (!ok) return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const adminClient = createAdmin(supabaseUrl, serviceKey);
  const { data: pedido, error } = await adminClient
    .from('prod_pedidos_orcamento')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error || !pedido) {
    return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  }

  return NextResponse.json({ pedido });
}

// Apagar um pedido de orçamento (teste ou engano) e a sua linha na carteira.
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!(adminEmail && user.email === adminEmail) && !(await isAdmin(supabaseUrl, serviceKey, user.id))) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const adminClient = createAdmin(supabaseUrl, serviceKey);
  await adminClient.from('prod_carteira').delete().eq('origem', 'orcamento').eq('origem_id', id);
  // Anexos das notas (as notas apagam-se em cascata com o pedido)
  const { data: ficheiros } = await adminClient.storage.from('orcamentos_anexos').list(id, { limit: 1000 });
  if (ficheiros?.length) await adminClient.storage.from('orcamentos_anexos').remove(ficheiros.map(f => `${id}/${f.name}`));
  const { data, error } = await adminClient.from('prod_pedidos_orcamento').delete().eq('id', id).select('id');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

const ESTADOS_PEDIDO = ['pendente_orcamento', 'orcamento_enviado', 'aceite', 'recusado', 'aguardar_pecas', 'em_producao', 'enviado', 'concluido', 'cancelado'];

// Mudar o estado do pedido (admin). Fica registado como nota interna na cronologia.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!(adminEmail && user.email === adminEmail) && !(await isAdmin(supabaseUrl, serviceKey, user.id))) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const b = await req.json().catch(() => ({}));
  const estado = String(b.estado ?? '');
  if (!ESTADOS_PEDIDO.includes(estado)) return NextResponse.json({ error: 'Estado inválido.' }, { status: 400 });

  const adminClient = createAdmin(supabaseUrl, serviceKey);
  const { data: antes } = await adminClient.from('prod_pedidos_orcamento').select('estado').eq('id', id).maybeSingle();
  if (!antes) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  if (antes.estado === estado) return NextResponse.json({ ok: true });

  const { error } = await adminClient.from('prod_pedidos_orcamento').update({ estado }).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await adminClient.from('prod_orcamento_notas').insert({ pedido_id: id, texto: `Estado alterado: ${b.de_label ?? antes.estado} → ${b.para_label ?? estado}` });
  return NextResponse.json({ ok: true });
}
