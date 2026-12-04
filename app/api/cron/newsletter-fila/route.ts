// Envia, todos os dias, os emails de newsletter que ficaram na fila (até ao limite diário).
// Vercel Cron (vercel.json): todos os dias às 08:00 UTC, com 'Authorization: Bearer <CRON_SECRET>'.
import { createClient as createAdmin } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { processarFila } from '@/lib/newsletter';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = req.headers.get('x-cron-secret') ?? req.nextUrl.searchParams.get('secret');
  const ok = secret === process.env.CRON_SECRET || req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`;
  if (!ok) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  return NextResponse.json(await processarFila(admin));
}
