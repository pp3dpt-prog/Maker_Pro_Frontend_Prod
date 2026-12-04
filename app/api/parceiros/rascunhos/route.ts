// Rascunhos de encomenda do Parceiro (guardar e continuar depois).
//   GET → lista   POST { id?, nome, dados } → cria/atualiza   DELETE ?id=
import { NextResponse } from 'next/server';
import { contextoRevendedor } from '@/lib/revendedores-server';

const MAX_RASCUNHOS = 30;

export async function GET() {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { data } = await ctx.admin.from('prod_parceiros_rascunhos')
    .select('id, nome, dados, updated_at').eq('user_id', ctx.rev.user_id).order('updated_at', { ascending: false });
  return NextResponse.json({ rascunhos: data ?? [] });
}

export async function POST(request: Request) {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const b = await request.json().catch(() => ({}));
  const nome = String(b.nome ?? '').trim().slice(0, 120) || `Rascunho ${new Date().toLocaleDateString('pt-PT')}`;
  const dados = b.dados && typeof b.dados === 'object' ? b.dados : null;
  if (!dados) return NextResponse.json({ error: 'Nada para guardar.' }, { status: 400 });
  if (JSON.stringify(dados).length > 200_000) return NextResponse.json({ error: 'Rascunho demasiado grande.' }, { status: 400 });

  if (b.id) {
    const { data, error } = await ctx.admin.from('prod_parceiros_rascunhos')
      .update({ nome, dados, updated_at: new Date().toISOString() })
      .eq('id', b.id).eq('user_id', ctx.rev.user_id).select('id').maybeSingle();
    if (error || !data) return NextResponse.json({ error: 'Não foi possível guardar.' }, { status: 500 });
    return NextResponse.json({ id: data.id });
  }
  const { count } = await ctx.admin.from('prod_parceiros_rascunhos').select('id', { count: 'exact', head: true }).eq('user_id', ctx.rev.user_id);
  if ((count ?? 0) >= MAX_RASCUNHOS) return NextResponse.json({ error: `Máximo de ${MAX_RASCUNHOS} rascunhos. Apaga algum.` }, { status: 400 });
  const { data, error } = await ctx.admin.from('prod_parceiros_rascunhos')
    .insert({ user_id: ctx.rev.user_id, nome, dados }).select('id').single();
  if (error || !data) return NextResponse.json({ error: 'Não foi possível guardar.' }, { status: 500 });
  return NextResponse.json({ id: data.id });
}

export async function DELETE(request: Request) {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const id = new URL(request.url).searchParams.get('id') ?? '';
  await ctx.admin.from('prod_parceiros_rascunhos').delete().eq('id', id).eq('user_id', ctx.rev.user_id);
  return NextResponse.json({ ok: true });
}
