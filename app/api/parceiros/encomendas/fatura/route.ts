// Fatura de uma encomenda de parceiro: link temporário (10 min). O parceiro só vê as suas; o admin vê todas.
import { NextResponse } from 'next/server';
import { BUCKET_PARCEIROS, contextoParceiro } from '@/lib/parceirosFicheiros';

export async function GET(request: Request) {
  const ctx = await contextoParceiro();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const { data: enc } = await ctx.admin.from('prod_loja_encomendas')
    .select('numero, revendedor_id, fatura_path, fatura_nome').eq('id', id).maybeSingle();
  if (!enc?.fatura_path) return NextResponse.json({ error: 'Fatura não encontrada.' }, { status: 404 });
  if (!ctx.isAdmin && enc.revendedor_id !== ctx.userId) return NextResponse.json({ error: 'Sem permissão.' }, { status: 403 });
  const { data, error } = await ctx.admin.storage.from(BUCKET_PARCEIROS)
    .createSignedUrl(enc.fatura_path, 60 * 10, { download: enc.fatura_nome || `fatura-${enc.numero}.pdf` });
  if (error || !data) return NextResponse.json({ error: 'Não foi possível gerar o link.' }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
