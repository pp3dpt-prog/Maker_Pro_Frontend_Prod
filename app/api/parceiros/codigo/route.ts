// Valida um código de campanha para o parceiro autenticado (não consome usos).
import { NextResponse } from 'next/server';
import { contextoRevendedor, validarCodigo } from '@/lib/revendedores-server';

export async function POST(request: Request) {
  const ctx = await contextoRevendedor();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { codigo } = await request.json().catch(() => ({}));
  const c = await validarCodigo(ctx.admin, String(codigo ?? ''), ctx.rev.user_id);
  if (!c) return NextResponse.json({ error: 'Código inválido, expirado ou esgotado.' }, { status: 400 });
  const { id: _id, ...publico } = c;
  return NextResponse.json({ codigo: publico });
}
