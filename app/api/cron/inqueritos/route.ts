// Cron diário — inquéritos de feedback automáticos (só PP3D; as reparações PPtronica ficam de fora):
//  1. Orçamentos enviados sem resposta: quando o link do orçamento expira (7 dias), envia por
//     email o inquérito "não respondeu" (uma vez por pedido; só orçamentos expirados há < 30 dias).
//  2. Quem recusou e viu o inquérito no ecrã mas não respondeu: passados 2 dias, recebe-o uma
//     vez por email.
// Máximo de emails por execução para não gastar a quota do Resend. Protegido por CRON_SECRET.
import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { criarInquerito, enviarEmailInquerito, type Situacao } from '@/lib/inqueritos';
import { marcaDoPedido, type Marca } from '@/lib/remetentes';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_EMAILS = 20;
const DIA = 86_400_000;

export async function GET(req: NextRequest) {
  const secret = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    ?? req.headers.get('x-cron-secret') ?? req.nextUrl.searchParams.get('secret');
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const agora = Date.now();
  let enviados = 0;
  const erros: string[] = [];

  // 1. Sem resposta ao orçamento
  const { data: pedidos } = await admin.from('prod_pedidos_orcamento')
    .select('id, tipo_pedido, contacto_nome, contacto_email, contacto_telefone, design_nome, equipamento, token_expira_em')
    .eq('estado', 'orcamento_enviado')
    .neq('tipo_pedido', 'reparacao') // inquéritos só da PP3D
    .not('contacto_email', 'is', null)
    .lt('token_expira_em', new Date(agora).toISOString())
    .gt('token_expira_em', new Date(agora - 30 * DIA).toISOString());

  if (pedidos?.length) {
    const { data: jaTem } = await admin.from('prod_inqueritos').select('pedido_id').in('pedido_id', pedidos.map(p => p.id));
    const comInquerito = new Set((jaTem ?? []).map(i => i.pedido_id));
    for (const p of pedidos) {
      if (enviados >= MAX_EMAILS) break;
      if (comInquerito.has(p.id)) continue;
      const r = await criarInquerito(admin, {
        marca: marcaDoPedido(p), situacao: 'sem_resposta', canal: 'email', pedido_id: p.id,
        nome: p.contacto_nome, email: p.contacto_email, telefone: p.contacto_telefone, assunto: p.equipamento ?? p.design_nome,
      });
      if ('error' in r) erros.push(`${p.id}: ${r.error}`);
      else if (r.erroEnvio) erros.push(`${p.id}: ${r.erroEnvio}`);
      else enviados++;
    }
  }

  // 2. Recusou, viu o inquérito no ecrã e não respondeu → email (uma vez)
  const { data: pendentes } = await admin.from('prod_inqueritos')
    .select('id, token, marca, situacao, nome, email, assunto')
    .eq('situacao', 'recusou').eq('canal_envio', 'link')
    .is('respondido_em', null).not('email', 'is', null)
    .lt('created_at', new Date(agora - 2 * DIA).toISOString())
    .gt('created_at', new Date(agora - 30 * DIA).toISOString());

  for (const i of pendentes ?? []) {
    if (enviados >= MAX_EMAILS) break;
    const erro = await enviarEmailInquerito({ ...i, marca: i.marca as Marca, situacao: i.situacao as Situacao, email: i.email! });
    if (erro) { erros.push(`${i.id}: ${erro}`); continue; }
    await admin.from('prod_inqueritos').update({ canal_envio: 'email', enviado_em: new Date().toISOString() }).eq('id', i.id);
    enviados++;
  }

  return NextResponse.json({ ok: true, enviados, erros });
}
