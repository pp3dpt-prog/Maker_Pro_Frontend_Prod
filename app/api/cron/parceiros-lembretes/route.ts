// Cron diário — encomendas de parceiros:
//  1. verifica pagamentos MB WAY / Multibanco pendentes no IfThenPay e marca as encomendas pagas
//  2. lembretes de vencimento ao parceiro: 3 dias antes, no dia, 3 e 7 dias depois (cada um uma vez)
//  3. resumo das encomendas vencidas para a pp3d
// Protegido por CRON_SECRET (header Authorization: Bearer da Vercel, x-cron-secret ou ?secret=).
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/revendedores-server';
import { verificarPendentes } from '@/lib/revendedores-pagamentos';
import { avisoEncomendaParceiro } from '@/lib/loja-email';

export const runtime = 'nodejs';
export const maxDuration = 60;

const eur = (c: number) => (c / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const hojeLisboa = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date()); // AAAA-MM-DD
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

function lembreteDevido(dias: number): 'd-3' | 'd0' | 'd+3' | 'd+7' | null {
  if (dias >= 1 && dias <= 3) return 'd-3';
  if (dias === 0) return 'd0';
  if (dias <= -7) return 'd+7';
  if (dias <= -3) return 'd+3';
  return null;
}

export async function GET(req: NextRequest) {
  const secret = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    ?? req.headers.get('x-cron-secret') ?? req.nextUrl.searchParams.get('secret');
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = adminDb();
  const pagamentos = await verificarPendentes(admin);

  const hoje = hojeLisboa();
  const { data: encs } = await admin.from('prod_loja_encomendas')
    .select('id, numero, total_cents, data_vencimento, prazo_pagamento, lembretes, revendedor_id, estado')
    .not('revendedor_id', 'is', null)
    .not('data_vencimento', 'is', null)
    .is('pago_em', null)
    .neq('estado', 'cancelada');

  const emails = new Map<string, string | null>();
  const nomeLoja = new Map<string, string>();
  const { data: revs } = await admin.from('prod_revendedores').select('user_id, nome_loja');
  for (const r of revs ?? []) if (r.nome_loja) nomeLoja.set(r.user_id, r.nome_loja);

  let enviados = 0;
  const vencidas: string[] = [];
  for (const e of encs ?? []) {
    const dias = diasEntre(hoje, e.data_vencimento);
    const venc = new Date(`${e.data_vencimento}T12:00:00Z`).toLocaleDateString('pt-PT');
    if (dias < 0) vencidas.push(`#${e.numero} · ${nomeLoja.get(e.revendedor_id) ?? 'parceiro'} · ${eur(e.total_cents)} · venceu a ${venc} (há ${-dias} dia(s))`);

    const chave = lembreteDevido(dias);
    const ja: string[] = e.lembretes ?? [];
    if (!chave || ja.includes(chave)) continue;

    if (!emails.has(e.revendedor_id)) {
      const { data: u } = await admin.auth.admin.getUserById(e.revendedor_id);
      emails.set(e.revendedor_id, u?.user?.email ?? null);
    }
    const email = emails.get(e.revendedor_id);
    if (email) {
      const titulo = chave === 'd-3' ? `Pagamento vence a ${venc}`
        : chave === 'd0' ? 'Pagamento vence hoje'
        : `Pagamento em atraso desde ${venc}`;
      const texto = `${chave === 'd-3' ? `A encomenda nº ${e.numero} (${eur(e.total_cents)}) vence daqui a ${dias} dia(s).`
        : chave === 'd0' ? `A encomenda nº ${e.numero} (${eur(e.total_cents)}) vence hoje.`
        : `A encomenda nº ${e.numero} (${eur(e.total_cents)}) está por pagar há ${-dias} dia(s).`}

Podes pagar em segundos por MB WAY, por referência Multibanco ou por cartão no teu painel:
https://pp3d.pt/dashboard?tab=parceiro

Se já pagaste, ignora esta mensagem.`;
      await avisoEncomendaParceiro({ para: email, numero: e.numero, titulo, texto });
    }
    await admin.from('prod_loja_encomendas').update({ lembretes: [...ja, chave] }).eq('id', e.id);
    enviados++;
  }

  // Resumo para a pp3d às segundas-feiras ou quando há algo vencido há 3/7 dias
  const segunda = new Date().getUTCDay() === 1;
  if (vencidas.length && (segunda || (encs ?? []).some(e => [-3, -7].includes(diasEntre(hoje, e.data_vencimento))))) {
    await avisoEncomendaParceiro({
      para: 'admin', numero: 0,
      titulo: `${vencidas.length} encomenda(s) de parceiros vencida(s)`,
      texto: vencidas.join('\n'),
    });
  }

  return NextResponse.json({ ok: true, pagamentos, lembretes: enviados, vencidas: vencidas.length });
}
