// Associar um pedido/reparação a um cliente (admin).
//  conta_id: id de uma conta do pp3d.pt → o pedido passa a aparecer no dashboard desse cliente;
//            null → fica só no admin (sem conta).
//  contacto: nome, email, telefone, empresa, morada do cliente neste pedido.
import { NextRequest, NextResponse } from 'next/server';
import { exigirAdmin } from '@/lib/admin/servidor';

const txt = (v: unknown, max = 300) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await exigirAdmin();
  if (r.erro) return r.erro;
  const { data: p } = await r.admin.from('prod_pedidos_orcamento').select('user_id').eq('id', id).maybeSingle();
  if (!p) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  const { data: perfil } = await r.admin.from('prod_perfis').select('id, email, nome_completo, nif, role').eq('id', p.user_id).maybeSingle();
  // Pedidos "sem conta" ficam guardados na conta do admin
  const conta = perfil && perfil.role !== 'admin' ? { id: perfil.id, email: perfil.email ?? '', nome: perfil.nome_completo ?? '', nif: perfil.nif ?? '' } : null;
  return NextResponse.json({ conta });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await exigirAdmin();
  if (r.erro) return r.erro;
  const { admin, userId } = r;
  const b = await req.json().catch(() => ({}));

  const { data: antes } = await admin.from('prod_pedidos_orcamento').select('user_id, contacto_nome').eq('id', id).maybeSingle();
  if (!antes) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });

  let contaId: string | null = null, contaDesc = '';
  if (b.conta_id) {
    const { data: perfil } = await admin.from('prod_perfis').select('id, email, nome_completo, role').eq('id', String(b.conta_id)).maybeSingle();
    if (!perfil || perfil.role === 'admin') return NextResponse.json({ error: 'Conta de cliente não encontrada.' }, { status: 404 });
    contaId = perfil.id; contaDesc = perfil.nome_completo || perfil.email || perfil.id.slice(0, 8);
  }

  const c = b.contacto ?? {};
  const nome = txt(c.nome, 200);
  if (!nome) return NextResponse.json({ error: 'Indica o nome do cliente.' }, { status: 400 });
  const email = txt(c.email, 200) ?? '';
  if (email && !/\S+@\S+\.\S+/.test(email)) return NextResponse.json({ error: 'Email inválido.' }, { status: 400 });

  const upd: Record<string, unknown> = {
    user_id: contaId ?? userId,   // sem conta: fica na conta do admin, como os registos feitos à mão
    contacto_nome: nome,
    contacto_email: email,
    contacto_telefone: txt(c.telefone, 60) ?? '',
    empresa: txt(c.empresa, 200),
  };
  if (c.morada !== undefined) { upd.morada_envio = txt(c.morada, 500); }
  const { error } = await admin.from('prod_pedidos_orcamento').update(upd).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const mudouConta = (antes.user_id !== upd.user_id);
  if (mudouConta || antes.contacto_nome !== nome) {
    await admin.from('prod_orcamento_notas').insert({
      pedido_id: id,
      texto: contaId ? `Associado ao cliente ${contaDesc} (conta do pp3d.pt).` : `Cliente: ${nome} (sem conta no pp3d.pt).`,
    });
  }
  return NextResponse.json({ ok: true });
}
