// Plano anual (/admin/plano): tipos, leitura/gravação em prod_plano_* e o "real" do ano,
// calculado a partir das linhas da carteira (mesma fonte que o painel Geral).
import { supabase } from '@/lib/supabaseClient';
import { carregarTudo, type Linha } from '@/components/admin/carteira/dados';

export type Seccao = 'receita' | 'custo' | 'marketing' | 'investimento' | 'objetivo' | 'kpi' | 'campanha' | 'risco' | 'tarefa';
export type Marca = 'pp3d' | 'pptronica' | 'ambas';
export type Estado = 'por_fazer' | 'em_curso' | 'feito' | 'cancelado';
export type Nivel = 'alto' | 'medio' | 'baixo';

export interface Item {
  id: string; ano: number; seccao: Seccao; marca: Marca | null; nome: string; detalhe: string | null;
  meta: number | null; meta_texto: string | null; atual: number | null;
  t1: number | null; t2: number | null; t3: number | null; t4: number | null;
  trimestre: number | null; nivel: Nivel | null; estado: Estado | null; ordem: number; atualizado_em: string;
}
export interface Ano { ano: number; titulo: string; resumo: string | null; doc_url: string | null; atualizado_em: string }
export interface Revisao { id: string; ano: number; data: string; texto: string; criado_em: string }
export interface Alteracao {
  id: number; ano: number; tabela: 'item' | 'ano' | 'revisao'; registo_id: string | null; seccao: Seccao | null;
  nome: string | null; acao: 'criado' | 'alterado' | 'apagado'; campo: string | null;
  antes: string | null; depois: string | null; user_email: string | null; criado_em: string;
}

export const MARCAS: Record<Marca, [string, string]> = {
  pp3d: ['PP3D', '#60a5fa'],
  pptronica: ['PPtronica', '#f59e0b'],
  ambas: ['Ambas', '#a78bfa'],
};
export const ESTADOS: Record<Estado, [string, string]> = {
  por_fazer: ['Por fazer', '#94a3b8'],
  em_curso: ['Em curso', '#fbbf24'],
  feito: ['Feito', '#34d399'],
  cancelado: ['Cancelado', '#64748b'],
};
export const NIVEIS: Record<Nivel, [string, string]> = {
  alto: ['Alto', '#f87171'],
  medio: ['Médio', '#fbbf24'],
  baixo: ['Baixo', '#34d399'],
};
export const TRIMESTRES = [1, 2, 3, 4] as const;
export const NOME_T: Record<number, string> = { 1: 'T1 · jan–mar', 2: 'T2 · abr–jun', 3: 'T3 · jul–set', 4: 'T4 · out–dez' };

export const euros = (v: number | null | undefined) =>
  `${Math.round(v ?? 0).toLocaleString('pt-PT')} €`;
export const totalReceita = (i: Item) => (i.t1 ?? 0) + (i.t2 ?? 0) + (i.t3 ?? 0) + (i.t4 ?? 0);
export const previstoT = (i: Item, t: number) => (t === 1 ? i.t1 : t === 2 ? i.t2 : t === 3 ? i.t3 : i.t4) ?? 0;
export const trimestreDe = (dataIso: string) => Math.floor((Number(dataIso.slice(5, 7)) - 1) / 3) + 1;

export async function carregarPlano(ano: number) {
  const [a, i, r] = await Promise.all([
    supabase.from('prod_plano_anos').select('*').eq('ano', ano).maybeSingle(),
    supabase.from('prod_plano_itens').select('*').eq('ano', ano).order('seccao').order('ordem'),
    supabase.from('prod_plano_revisoes').select('*').eq('ano', ano).order('data', { ascending: false }).order('criado_em', { ascending: false }),
  ]);
  const erro = [a, i, r].find(x => x.error)?.error?.message ?? null;
  return {
    ano: (a.data ?? null) as Ano | null,
    itens: (i.data ?? []) as Item[],
    revisoes: (r.data ?? []) as Revisao[],
    erro,
  };
}

export async function anosComPlano(): Promise<number[]> {
  const { data } = await supabase.from('prod_plano_anos').select('ano').order('ano', { ascending: false });
  return (data ?? []).map((x: { ano: number }) => x.ano);
}

export async function guardarItem(id: string, patch: Partial<Item>) {
  return supabase.from('prod_plano_itens').update({ ...patch, atualizado_em: new Date().toISOString() }).eq('id', id);
}

export async function novoItem(ano: number, seccao: Seccao, ordem: number) {
  const base: Partial<Item> = { ano, seccao, nome: '', ordem, marca: seccao === 'receita' ? 'pp3d' : 'ambas' };
  if (seccao === 'campanha' || seccao === 'tarefa' || seccao === 'investimento') base.estado = 'por_fazer';
  if (seccao === 'risco') base.nivel = 'medio';
  return supabase.from('prod_plano_itens').insert(base).select('*').single();
}

export async function apagarItem(id: string) {
  return supabase.from('prod_plano_itens').delete().eq('id', id);
}

export async function guardarAno(ano: number, patch: Partial<Ano>) {
  return supabase.from('prod_plano_anos').update({ ...patch, atualizado_em: new Date().toISOString() }).eq('ano', ano);
}

// Copia o plano de um ano para o seguinte (estados e progresso voltam ao início), para não começar do zero.
export async function copiarPlano(de: number, para: number) {
  const { ano, itens } = await carregarPlano(de);
  if (!ano) return { error: { message: `Não há plano de ${de} para copiar.` } };
  const a = await supabase.from('prod_plano_anos').insert({
    ano: para, titulo: ano.titulo.replace(String(de), String(para)), resumo: ano.resumo, doc_url: null,
  });
  if (a.error) return a;
  if (!itens.length) return a;
  return supabase.from('prod_plano_itens').insert(itens.map(i => ({
    ano: para, seccao: i.seccao, marca: i.marca, nome: i.nome, detalhe: i.detalhe, meta: i.meta, meta_texto: i.meta_texto,
    atual: i.seccao === 'objetivo' && i.atual != null ? 0 : null,
    t1: i.t1, t2: i.t2, t3: i.t3, t4: i.t4, trimestre: i.trimestre, nivel: i.nivel,
    estado: i.estado ? 'por_fazer' : null, ordem: i.ordem,
  })));
}

export async function novaRevisao(ano: number, data: string, texto: string) {
  return supabase.from('prod_plano_revisoes').insert({ ano, data, texto });
}
// Registo de alterações (escrito por trigger na base de dados; ver scripts/sql/plano_historico.sql).
export async function carregarHistorico(ano: number, limite = 500) {
  const { data, error } = await supabase.from('prod_plano_historico').select('*')
    .eq('ano', ano).order('criado_em', { ascending: false }).order('id', { ascending: false }).limit(limite);
  return { alteracoes: (data ?? []) as Alteracao[], erro: error?.message ?? null };
}

export async function apagarRevisao(id: string) {
  return supabase.from('prod_plano_revisoes').delete().eq('id', id);
}

// ── Real do ano, a partir da carteira ───────────────────────────────────────
// A carteira não guarda a marca: uma receita conta como PPtronica quando vem de uma reparação
// (referência REP-…) ou tem categoria de reparação; tudo o resto conta como PP3D.
export const marcaDaLinha = (l: Linha): 'pp3d' | 'pptronica' =>
  /^REP-/i.test(l.descricao) || /repara/i.test(l.categoria) ? 'pptronica' : 'pp3d';

export interface Real {
  receita: Record<'pp3d' | 'pptronica', number[]>; // índice 0..3 = T1..T4
  despesa: number[];
  publicidade: number[];
  linhas: number;
}

export async function carregarReal(ano: number): Promise<Real & { erro: string | null }> {
  const { linhas, erro } = await carregarTudo();
  const real: Real = { receita: { pp3d: [0, 0, 0, 0], pptronica: [0, 0, 0, 0] }, despesa: [0, 0, 0, 0], publicidade: [0, 0, 0, 0], linhas: 0 };
  for (const l of linhas) {
    if (!l.data.startsWith(`${ano}-`)) continue;
    const t = trimestreDe(l.data) - 1;
    const v = l.valorCents / 100;
    real.linhas++;
    if (l.tipo === 'receita') real.receita[marcaDaLinha(l)][t] += v;
    else {
      real.despesa[t] += v;
      if (/publicidade|marketing|an[uú]ncio/i.test(l.categoria)) real.publicidade[t] += v;
    }
  }
  return { ...real, erro };
}
