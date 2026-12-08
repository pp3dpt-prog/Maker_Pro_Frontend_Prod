// Admin — inquéritos de feedback: listar (com estatísticas), criar/enviar (email ou WhatsApp) e apagar.
import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { assertAdmin } from '@/lib/assertAdmin';
import { criarInquerito, linkInquerito, linkWhatsApp, type Canal, type Situacao } from '@/lib/inqueritos';
import { marcaDoPedido, type Marca } from '@/lib/remetentes';

const db = () => createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

export async function GET(req: NextRequest) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const pedidoId = req.nextUrl.searchParams.get('pedido_id');
  let q = db().from('prod_inqueritos').select('*, pedido:prod_pedidos_orcamento(preco_estimado)').order('created_at', { ascending: false }).limit(500);
  if (pedidoId) q = q.eq('pedido_id', pedidoId);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const itens = (data ?? []).map(i => ({ ...i, link: linkInquerito(i.token), whatsapp: linkWhatsApp(i) }));
  return NextResponse.json({ itens });
}

export async function POST(req: NextRequest) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const b = await req.json().catch(() => null) as {
    pedido_id?: string; marca?: Marca; situacao?: Situacao; canal?: Canal;
    nome?: string; email?: string; telefone?: string; assunto?: string;
  } | null;
  if (!b) return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 });
  const canal: Canal = b.canal === 'email' || b.canal === 'whatsapp' ? b.canal : 'link';
  const admin = db();

  let dados = {
    marca: 'pp3d' as Marca, // por agora os inquéritos são só da PP3D
    situacao: (['recusou', 'sem_resposta', 'questao'].includes(b.situacao ?? '') ? b.situacao : 'questao') as Situacao,
    nome: b.nome ?? null, email: b.email ?? null, telefone: b.telefone ?? null, assunto: b.assunto ?? null,
    pedido_id: null as string | null,
  };

  if (b.pedido_id) {
    const { data: p } = await admin.from('prod_pedidos_orcamento')
      .select('id, tipo_pedido, estado, contacto_nome, contacto_email, contacto_telefone, design_nome, equipamento')
      .eq('id', b.pedido_id).maybeSingle();
    if (!p) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
    if (marcaDoPedido(p) !== 'pp3d') return NextResponse.json({ error: 'Os inquéritos são só para pedidos da PP3D.' }, { status: 400 });
    dados = {
      marca: marcaDoPedido(p),
      situacao: b.situacao ?? (p.estado === 'recusado' ? 'recusou' : p.estado === 'orcamento_enviado' ? 'sem_resposta' : 'questao'),
      nome: p.contacto_nome, email: p.contacto_email, telefone: p.contacto_telefone,
      assunto: p.equipamento ?? p.design_nome, pedido_id: p.id,
    };
  }

  if (canal === 'email' && !dados.email?.trim()) return NextResponse.json({ error: 'Falta o email do cliente.' }, { status: 400 });
  if (!dados.nome?.trim() && !dados.email?.trim() && !dados.telefone?.trim()) {
    return NextResponse.json({ error: 'Indique pelo menos o nome, o email ou o telefone.' }, { status: 400 });
  }

  const r = await criarInquerito(admin, { ...dados, canal });
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: 500 });
  return NextResponse.json({ ok: true, link: r.link, whatsapp: r.whatsapp, erroEnvio: r.erroEnvio, id: r.inquerito.id });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id em falta.' }, { status: 400 });
  const { error } = await db().from('prod_inqueritos').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
