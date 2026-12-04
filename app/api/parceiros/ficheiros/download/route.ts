// Link de download temporário (10 min) para um ficheiro partilhado com parceiros.
// GET ?id=… → redireciona para o URL assinado.
import { NextResponse } from 'next/server';
import { BUCKET_PARCEIROS, contextoParceiro } from '@/lib/parceirosFicheiros';

export async function GET(request: Request) {
  const ctx = await contextoParceiro();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });

  const id = new URL(request.url).searchParams.get('id') ?? '';
  const { data: f } = await ctx.admin.from('prod_parceiros_ficheiros')
    .select('path, nome, parceiro_id').eq('id', id).maybeSingle();
  if (!f) return NextResponse.json({ error: 'Ficheiro não encontrado.' }, { status: 404 });
  if (!ctx.isAdmin && f.parceiro_id !== null && f.parceiro_id !== ctx.userId) {
    return NextResponse.json({ error: 'Sem permissão.' }, { status: 403 });
  }

  const { data, error } = await ctx.admin.storage.from(BUCKET_PARCEIROS)
    .createSignedUrl(f.path, 60 * 10, { download: f.nome });
  if (error || !data) return NextResponse.json({ error: 'Não foi possível gerar o link.' }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
