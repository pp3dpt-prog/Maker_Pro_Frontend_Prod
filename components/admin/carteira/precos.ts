// Preço de venda sugerido: markup % sobre o custo médio ponderado, por categoria e escalão
// de custo, com preço mínimo opcional. Regime de isenção de IVA: o custo já inclui o IVA pago
// e o preço sugerido é o preço final (não se acrescenta IVA).
import { supabase } from '@/lib/supabaseClient';

export interface RegraPreco {
  id: string;
  categoria: string | null;      // null = regra geral
  custo_ate_cents: number | null; // escalão: custos por unidade até este valor (null = sem limite)
  markup_pct: number;
  minimo_cents: number | null;
  ordem: number;
}

export async function carregarRegras(): Promise<RegraPreco[]> {
  const { data } = await supabase.from('prod_inv_regras_preco').select('*').order('ordem');
  return ((data ?? []) as any[]).map(r => ({
    ...r,
    custo_ate_cents: r.custo_ate_cents == null ? null : Number(r.custo_ate_cents),
    markup_pct: Number(r.markup_pct),
  }));
}

/** Regra que se aplica: as da categoria (se houver) senão as gerais; o primeiro escalão que cobre o custo. */
export function regraPara(regras: RegraPreco[], categoria: string, custoCents: number): RegraPreco | null {
  const daCat = regras.filter(r => r.categoria === categoria);
  const lista = (daCat.length ? daCat : regras.filter(r => r.categoria == null))
    .sort((a, b) => (a.custo_ate_cents ?? Infinity) - (b.custo_ate_cents ?? Infinity));
  return lista.find(r => r.custo_ate_cents == null || custoCents <= r.custo_ate_cents) ?? lista[lista.length - 1] ?? null;
}

const UNIDADES_FRACAO = ['g', 'ml'];

/** Arredonda para cima: < 10 € → ao 0,10 €; ≥ 10 € → termina em ,90. Unidades g/ml não se arredondam. */
export function arredondarPreco(cents: number, unidade: string): number {
  if (UNIDADES_FRACAO.includes(unidade)) return Math.round(cents * 100) / 100;
  if (cents < 1000) return Math.ceil(Math.round(cents) / 10) * 10;
  const final = Math.floor(cents / 100) * 100 + 90;
  return final >= Math.round(cents) ? final : final + 100;
}

export interface Sugestao { regra: RegraPreco; base: number; sugerido: number }

export function sugerirPreco(regras: RegraPreco[], categoria: string, unidade: string, custoCents: number | null): Sugestao | null {
  if (custoCents == null || !(custoCents > 0)) return null;
  const regra = regraPara(regras, categoria, custoCents);
  if (!regra) return null;
  const base = Math.max(custoCents * (1 + regra.markup_pct / 100), regra.minimo_cents ?? 0);
  return { regra, base, sugerido: arredondarPreco(base, unidade) };
}

/** Margem sobre o preço de venda (%): (preço − custo) ÷ preço. */
export function margemPct(precoCents: number, custoCents: number): number {
  return precoCents > 0 ? ((precoCents - custoCents) / precoCents) * 100 : 0;
}

export type AlertaPreco = 'abaixo_custo' | 'margem_baixa' | null;
/** Abaixo do custo, ou abaixo de 90% do preço da regra (antes de arredondar). */
export function alertaPreco(precoCents: number | null, custoCents: number | null, sug: Sugestao | null): AlertaPreco {
  if (precoCents == null || custoCents == null) return null;
  if (precoCents < custoCents) return 'abaixo_custo';
  if (sug && precoCents < sug.base * 0.9) return 'margem_baixa';
  return null;
}

export const fmtPreco = (cents: number | null | undefined, unidade = 'un') => cents == null ? '—'
  : (cents / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: UNIDADES_FRACAO.includes(unidade) ? 4 : 2 });
