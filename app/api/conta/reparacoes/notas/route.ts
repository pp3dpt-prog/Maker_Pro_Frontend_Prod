// Dashboard do cliente: notas visíveis (e anexos) dos seus pedidos de reparação/orçamento.
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdmin } from '@supabase/supabase-js';

type Anexo = { path: string; nome: string; tipo: string; tamanho: number };

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: pedidos } = await admin.from('prod_pedidos_orcamento').select('id').eq('user_id', user.id);
  const ids = (pedidos ?? []).map(p => p.id);
  if (!ids.length) return NextResponse.json({ notas: {} });

  const { data: notas, error } = await admin.from('prod_orcamento_notas')
    .select('id, pedido_id, texto, anexos, criado_em')
    .in('pedido_id', ids).eq('visivel_cliente', true)
    .order('criado_em', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const paths = (notas ?? []).flatMap(n => ((n.anexos ?? []) as Anexo[]).map(a => a.path));
  const urls: Record<string, string> = {};
  if (paths.length) {
    const { data } = await admin.storage.from('orcamentos_anexos').createSignedUrls(paths, 60 * 60);
    for (const d of data ?? []) if (d.path && d.signedUrl) urls[d.path] = d.signedUrl;
  }

  const porPedido: Record<string, unknown[]> = {};
  for (const n of notas ?? []) {
    (porPedido[n.pedido_id] ??= []).push({
      id: n.id, texto: n.texto, criado_em: n.criado_em,
      anexos: ((n.anexos ?? []) as Anexo[]).map(a => ({ nome: a.nome, tipo: a.tipo, url: urls[a.path] ?? null })),
    });
  }
  return NextResponse.json({ notas: porPedido });
}
