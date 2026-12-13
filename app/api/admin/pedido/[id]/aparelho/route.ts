// Dados do aparelho de um pedido/reparação (admin): equipamento, marca, modelo, n.º de série,
// acessórios entregues, descrição do problema e apontamentos técnicos.
// Os apontamentos ficam em prod_pedidos_apontamentos (só admin) porque os clientes conseguem ler
// as linhas dos seus pedidos em prod_pedidos_orcamento.
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdmin } from '@supabase/supabase-js';

async function adminOuErro() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { erro: NextResponse.json({ error: 'Não autenticado.' }, { status: 401 }) };
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!(adminEmail && user.email === adminEmail)) {
    const { data } = await admin.from('prod_perfis').select('role').eq('id', user.id).maybeSingle();
    if (data?.role !== 'admin') return { erro: NextResponse.json({ error: 'Acesso negado.' }, { status: 403 }) };
  }
  return { admin };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await adminOuErro();
  if (r.erro) return r.erro;
  const { data } = await r.admin.from('prod_pedidos_apontamentos').select('texto, updated_at').eq('pedido_id', id).maybeSingle();
  return NextResponse.json({ apontamentos: data?.texto ?? '', apontamentos_em: data?.updated_at ?? null });
}

const txt = (v: unknown, max = 2000) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await adminOuErro();
  if (r.erro) return r.erro;
  const admin = r.admin;
  const b = await req.json().catch(() => ({}));

  const acessorios = Array.isArray(b.aparelho_acessorios)
    ? [...new Set((b.aparelho_acessorios as unknown[]).map(a => txt(a, 80)).filter((a): a is string => !!a))].slice(0, 40)
    : [];

  const { data: antes } = await admin.from('prod_pedidos_orcamento').select('id').eq('id', id).maybeSingle();
  if (!antes) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });

  const { error } = await admin.from('prod_pedidos_orcamento').update({
    equipamento: txt(b.equipamento, 200),
    aparelho_marca: txt(b.aparelho_marca, 120),
    aparelho_modelo: txt(b.aparelho_modelo, 120),
    aparelho_numero_serie: txt(b.aparelho_numero_serie, 120),
    aparelho_acessorios: acessorios,
    problema_descricao: txt(b.problema_descricao, 5000),
  }).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (typeof b.apontamentos === 'string') {
    const { error: e2 } = await admin.from('prod_pedidos_apontamentos')
      .upsert({ pedido_id: id, texto: b.apontamentos.slice(0, 20000), updated_at: new Date().toISOString() });
    if (e2) return NextResponse.json({ error: e2.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
