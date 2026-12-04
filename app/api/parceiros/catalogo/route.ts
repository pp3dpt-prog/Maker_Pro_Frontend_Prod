// Catálogo e condições do Parceiro/Revendedor autenticado.
import { NextResponse } from 'next/server';
import { contextoRevendedor, catalogoParceiro, portesParceiro } from '@/lib/revendedores-server';

export async function GET() {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const [produtos, portes] = await Promise.all([
    catalogoParceiro(ctx.admin, ctx.rev.user_id),
    portesParceiro(ctx.admin),
  ]);
  return NextResponse.json({ revendedor: ctx.rev, produtos, portes });
}
