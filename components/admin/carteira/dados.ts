// Gestão de carteira — junta numa só lista tudo o que mexe em dinheiro:
// encomendas da loja, pagamentos (subscrições/downloads), orçamentos aceites,
// lançamentos manuais e movimentos de inventário (compras e vendas de stock).
// O estado financeiro (recebido / fatura) de cada origem guarda-se em prod_carteira
// para não mexer nos fluxos existentes; os movimentos de inventário guardam-no em si.
import { supabase } from '@/lib/supabaseClient';

export type FaturaEstado = 'por_faturar' | 'emitida' | 'sem_fatura';
export type Origem = 'loja' | 'pagamento' | 'orcamento' | 'manual' | 'inventario';

export interface Linha {
  key: string;
  origem: Origem;
  origemId: string;
  tipo: 'receita' | 'despesa';
  data: string;              // yyyy-mm-dd
  entidade: string;
  descricao: string;
  categoria: string;
  valorCents: number;
  recebido: boolean;         // receita: recebido · despesa: pago
  fatura: FaturaEstado;
  faturaNumero: string | null;
  nif: string | null;
  estadoOrigem: string | null;
  link: string | null;
  notas: string | null;
}

export interface Envio {
  id: string; numero: number; created_at: string; estado: string; cliente: string;
  morada: string; transportadora: string | null; codigo_rastreio: string | null; url_rastreio: string | null;
  total_cents: number;
}

export interface Artigo {
  id: string; nome: string; categoria: string; marca: string | null; tipo_material: string | null; cor: string | null;
  unidade: string; stock_minimo: number; stock_aviso: number | null; qtd_encomenda: number | null;
  fornecedor: string | null; link_compra: string | null; ultima_compra: string | null;
  preco_venda_cents: number | null; revenda: boolean; notas: string | null; ativo: boolean;
  stock: number; comprado_qtd: number; comprado_cents: number; custo_unit_cents: number | null;
  vendido_qtd: number; vendido_cents: number; uso_proprio_qtd: number; producao_qtd: number; perda_qtd: number;
  custo_manual_cents: number | null; custo_compras_cents: number | null;
  venda_direta: boolean; venda_indireta: boolean; produto_id: string | null;
  reparacao_qtd: number; custo_ultima_compra_cents: number | null;
}

export interface Movimento {
  id: string; artigo_id: string; data: string; tipo: string; quantidade: number; valor_cents: number | null;
  entidade: string | null; pago: boolean; fatura_estado: FaturaEstado; fatura_numero: string | null; notas: string | null;
  encomenda_id: string | null; pedido_id: string | null;
}

export const ESTADOS_LOJA_PAGOS = ['pago', 'enviado', 'entregue'];
export const ESTADOS_ORC_FATURAVEIS = ['aceite', 'em_producao', 'enviado', 'concluido'];

export const TIPO_MOV_LABEL: Record<string, string> = {
  compra: '🛒 Compra', venda: '💶 Venda', uso_proprio: '🙋 Uso próprio',
  producao: '🖨️ Produção', reparacao: '🔧 Usado em reparação', perda: '🗑️ Perda / oferta', ajuste: '⚖️ Ajuste',
};

export const CATEGORIAS_ARTIGO = ['filamento', 'peca_reparacao', 'consumivel', 'tinta', 'material', 'embalagem', 'ferramenta', 'produto', 'outro'];
export const CAT_LABEL: Record<string, string> = {
  filamento: 'filamento', peca_reparacao: 'peça de reparação', consumivel: 'consumível', tinta: 'tinta', material: 'material',
  embalagem: 'embalagem', ferramenta: 'ferramenta', produto: 'produto', outro: 'outro',
};
export const catLabel = (c: string | null | undefined) => (c ? CAT_LABEL[c] ?? c : '');

// Reparações / orçamentos a que se pode ligar uma compra ou um gasto de stock
export interface PedidoRef { id: string; referencia: string; tipo_pedido: string; estado: string; titulo: string; cliente: string }
export const ESTADOS_PEDIDO_ATIVOS = ['pendente_orcamento', 'orcamento_enviado', 'aceite', 'aguardar_pecas', 'em_producao'];
export async function carregarPedidosRef(todos = false): Promise<PedidoRef[]> {
  let q = supabase.from('prod_pedidos_orcamento')
    .select('id, referencia, tipo_pedido, estado, design_nome, equipamento, aparelho_marca, aparelho_modelo, contacto_nome, empresa')
    .order('created_at', { ascending: false }).limit(500);
  if (!todos) q = q.in('estado', ESTADOS_PEDIDO_ATIVOS);
  const { data } = await q;
  return ((data ?? []) as any[]).map(p => ({
    id: p.id, referencia: p.referencia, tipo_pedido: p.tipo_pedido, estado: p.estado,
    titulo: p.design_nome || [p.aparelho_marca, p.aparelho_modelo].filter(Boolean).join(' ') || p.equipamento || '',
    cliente: p.empresa || p.contacto_nome || '',
  }));
}
export const nomePedido = (p: PedidoRef) => [p.referencia, p.titulo, p.cliente].filter(Boolean).join(' · ');
export const CATEGORIAS_DESPESA = ['filamento', 'tinta', 'material', 'embalagem', 'ferramenta', 'envios', 'software', 'publicidade', 'serviços', 'outro'];

const dia = (iso: string | null | undefined) => (iso ?? new Date().toISOString()).slice(0, 10);

export async function carregarTudo() {
  const [enc, pag, orc, cart, mov, art] = await Promise.all([
    supabase.from('prod_loja_encomendas').select('*').order('created_at', { ascending: false }),
    supabase.from('prod_pagamentos').select('*').order('created_at', { ascending: false }),
    supabase.from('prod_pedidos_orcamento').select('id, referencia, created_at, design_nome, equipamento, contacto_nome, contacto_email, empresa, estado, preco_estimado, tipo_pedido'),
    supabase.from('prod_carteira').select('*'),
    supabase.from('prod_inv_movimentos').select('*').order('data', { ascending: false }),
    supabase.from('prod_inv_stock').select('*').order('nome'),
  ]);
  const erro = [enc, pag, orc, cart, mov, art].find(r => r.error)?.error;

  const encs = (enc.data ?? []) as any[];
  const ids = [...new Set(encs.map(e => e.user_id).filter(Boolean))] as string[];
  const emails: Record<string, string> = {};
  if (ids.length) {
    const { data } = await supabase.from('prod_perfis').select('id, email').in('id', ids);
    (data ?? []).forEach((p: any) => { emails[p.id] = p.email; });
  }

  const carteira = (cart.data ?? []) as any[];
  const porOrigem = new Map<string, any>();
  carteira.forEach(c => { if (c.origem_id) porOrigem.set(`${c.origem}:${c.origem_id}`, c); });
  const artigos = (art.data ?? []) as Artigo[];
  const nomeArtigo = new Map(artigos.map(a => [a.id, a]));

  const linhas: Linha[] = [];

  for (const e of encs) {
    if (e.estado === 'cancelado' || e.estado === 'cancelada') continue;
    // Propostas de parceiro ainda não são vendas
    if (e.revendedor_id && ['proposta', 'proposta_respondida'].includes(e.estado)) continue;
    const c = porOrigem.get(`loja:${e.id}`);
    linhas.push({
      key: `loja:${e.id}`, origem: 'loja', origemId: e.id, tipo: 'receita', data: dia(e.created_at),
      entidade: e.morada_envio?.nome || emails[e.user_id] || '—',
      descricao: `${e.revendedor_id ? 'Parceiro · ' : ''}Encomenda #${e.numero}${e.codigo_usado ? ` · ${e.codigo_usado}` : ''}`,
      categoria: e.revendedor_id ? 'parceiros' : 'loja', valorCents: e.total_cents ?? 0,
      // Encomendas de parceiro: pagas quando têm pago_em (MB WAY, Multibanco, cartão ou marcada à mão)
      recebido: c?.recebido ?? (ESTADOS_LOJA_PAGOS.includes(e.estado) || !!e.pago_em),
      fatura: c?.fatura_estado ?? (e.revendedor_id && e.fatura_path ? 'emitida' : 'por_faturar'), faturaNumero: c?.fatura_numero ?? null,
      nif: e.nif ?? null, estadoOrigem: e.estado, link: e.revendedor_id ? '/admin/revendedores?aba=encomendas' : '/admin/loja/encomendas', notas: c?.notas ?? null,
    });
  }

  for (const p of (pag.data ?? []) as any[]) {
    const c = porOrigem.get(`pagamento:${p.id}`);
    const confirmado = !p.ifthenpay_order_id || p.ifthenpay_pago === true;
    linhas.push({
      key: `pagamento:${p.id}`, origem: 'pagamento', origemId: p.id, tipo: 'receita', data: dia(p.created_at),
      entidade: p.user_name || p.user_email || '—', descricao: p.plano_nome || p.descricao || p.tipo || 'Pagamento',
      categoria: p.tipo ?? 'plataforma', valorCents: Math.round(Number(p.valor ?? 0) * 100),
      recebido: c?.recebido ?? confirmado,
      fatura: c?.fatura_estado ?? (p.fatura_emitida ? 'emitida' : 'por_faturar'),
      faturaNumero: c?.fatura_numero ?? null, nif: p.user_nif ?? null,
      estadoOrigem: confirmado ? 'confirmado' : 'pendente', link: null, notas: c?.notas ?? null,
    });
  }

  for (const o of (orc.data ?? []) as any[]) {
    if (!ESTADOS_ORC_FATURAVEIS.includes(o.estado) || o.preco_estimado == null) continue;
    const c = porOrigem.get(`orcamento:${o.id}`);
    linhas.push({
      key: `orcamento:${o.id}`, origem: 'orcamento', origemId: o.id, tipo: 'receita', data: dia(o.created_at),
      entidade: o.empresa || o.contacto_nome || o.contacto_email || '—',
      descricao: `${o.referencia ?? 'Orçamento'}: ${o.design_nome || o.equipamento || o.tipo_pedido || ''}`.trim(),
      categoria: 'orçamento', valorCents: Math.round(Number(o.preco_estimado) * 100),
      recebido: c?.recebido ?? false, fatura: c?.fatura_estado ?? 'por_faturar', faturaNumero: c?.fatura_numero ?? null,
      nif: null, estadoOrigem: o.estado, link: `/admin/pedidos/${o.id}`, notas: c?.notas ?? null,
    });
  }

  for (const c of carteira.filter(c => c.origem === 'manual')) {
    linhas.push({
      key: `manual:${c.id}`, origem: 'manual', origemId: c.id, tipo: c.tipo, data: c.data,
      entidade: c.entidade ?? '—', descricao: c.descricao ?? '', categoria: c.categoria ?? 'outro',
      valorCents: c.valor_cents ?? 0, recebido: c.recebido ?? false, fatura: c.fatura_estado, faturaNumero: c.fatura_numero,
      nif: null, estadoOrigem: null, link: null, notas: c.notas,
    });
  }

  const movimentos = (mov.data ?? []) as Movimento[];
  for (const m of movimentos) {
    if ((m.tipo !== 'compra' && m.tipo !== 'venda') || !m.valor_cents) continue;
    if (m.encomenda_id) continue; // vendas pela loja: o dinheiro já está na encomenda
    const a = nomeArtigo.get(m.artigo_id);
    linhas.push({
      key: `inventario:${m.id}`, origem: 'inventario', origemId: m.id, tipo: m.tipo === 'compra' ? 'despesa' : 'receita',
      data: m.data, entidade: m.entidade ?? '—',
      descricao: `${m.tipo === 'compra' ? 'Compra' : 'Venda'}: ${a?.nome ?? 'artigo'} (${fmtQtd(m.quantidade)} ${a?.unidade ?? ''})`,
      categoria: a?.categoria ?? 'stock', valorCents: m.valor_cents, recebido: m.pago,
      fatura: m.fatura_estado, faturaNumero: m.fatura_numero, nif: null, estadoOrigem: null, link: null, notas: m.notas,
    });
  }

  linhas.sort((a, b) => b.data.localeCompare(a.data));

  const envios: Envio[] = encs
    .filter(e => e.entrega !== 'maos' && e.estado !== 'cancelado')
    .map(e => ({
      id: e.id, numero: e.numero, created_at: e.created_at, estado: e.estado,
      cliente: e.morada_envio?.nome || emails[e.user_id] || '—',
      morada: e.morada_envio ? [e.morada_envio.morada, e.morada_envio.codigo_postal, e.morada_envio.cidade].filter(Boolean).join(', ') : '—',
      transportadora: e.transportadora, codigo_rastreio: e.codigo_rastreio, url_rastreio: e.url_rastreio,
      total_cents: e.total_cents ?? 0,
    }));

  return { linhas, envios, artigos, movimentos, erro: erro?.message ?? null };
}

// Guarda recebido / fatura de uma linha na tabela certa.
export async function guardarEstado(l: Linha, patch: { recebido?: boolean; fatura?: FaturaEstado; faturaNumero?: string | null }) {
  const hoje = new Date().toISOString().slice(0, 10);
  if (l.origem === 'inventario') {
    const upd: any = {};
    if (patch.recebido !== undefined) { upd.pago = patch.recebido; upd.pago_em = patch.recebido ? hoje : null; }
    if (patch.fatura !== undefined) upd.fatura_estado = patch.fatura;
    if (patch.faturaNumero !== undefined) upd.fatura_numero = patch.faturaNumero;
    return supabase.from('prod_inv_movimentos').update(upd).eq('id', l.origemId);
  }
  const upd: any = { updated_at: new Date().toISOString() };
  if (patch.recebido !== undefined) { upd.recebido = patch.recebido; upd.recebido_em = patch.recebido ? hoje : null; }
  if (patch.fatura !== undefined) { upd.fatura_estado = patch.fatura; if (patch.fatura === 'emitida') upd.fatura_data = hoje; }
  if (patch.faturaNumero !== undefined) upd.fatura_numero = patch.faturaNumero;

  if (l.origem === 'manual') return supabase.from('prod_carteira').update(upd).eq('id', l.origemId);

  // Mantém o separador "Faturas" (prod_pagamentos.fatura_emitida) coerente
  if (l.origem === 'pagamento' && patch.fatura !== undefined) {
    const tratada = patch.fatura !== 'por_faturar';
    await supabase.from('prod_pagamentos').update({ fatura_emitida: tratada, fatura_emitida_em: tratada ? new Date().toISOString() : null }).eq('id', l.origemId);
  }
  // O "recebido" só se grava quando é alterado à mão (null = segue o estado da encomenda/pagamento).
  // A fatura grava-se sempre com o valor visível, para não voltar ao default ao criar a linha.
  const base = { origem: l.origem, origem_id: l.origemId, tipo: 'receita', data: l.data, entidade: l.entidade, descricao: l.descricao, valor_cents: l.valorCents, fatura_estado: l.fatura, fatura_numero: l.faturaNumero };
  return supabase.from('prod_carteira').upsert({ ...base, ...upd }, { onConflict: 'origem,origem_id' });
}

// Nível de stock: 'repor' = no mínimo ou abaixo (encomendar já); 'aviso' = a chegar ao fim; 'ok'.
export type NivelStock = 'ok' | 'aviso' | 'repor';
export function avisoDe(a: Pick<Artigo, 'stock_minimo' | 'stock_aviso'>): number {
  const min = Number(a.stock_minimo) || 0;
  return a.stock_aviso != null ? Number(a.stock_aviso) : min * 1.5;
}
export function nivelStock(a: Artigo): NivelStock {
  if (!a.ativo) return 'ok';
  const st = Number(a.stock), min = Number(a.stock_minimo) || 0;
  if (min <= 0 && a.stock_aviso == null) return st <= 0 && Number(a.comprado_qtd) > 0 ? 'repor' : 'ok';
  if (st <= min) return 'repor';
  if (st <= avisoDe(a)) return 'aviso';
  return 'ok';
}

export function fmtQtd(n: number | null | undefined) {
  if (n == null) return '—';
  return Number(n).toLocaleString('pt-PT', { maximumFractionDigits: 2 });
}

export function paraCents(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = parseFloat(t.replace(/\s/g, '').replace(',', '.'));
  return isNaN(n) ? null : Math.round(n * 100);
}

export function paraNum(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = parseFloat(t.replace(/\s/g, '').replace(',', '.'));
  return isNaN(n) ? null : n;
}

export function exportarCsv(nome: string, cabecalho: string[], linhas: (string | number | null)[][]) {
  const esc = (v: any) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '﻿' + [cabecalho, ...linhas].map(r => r.map(esc).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = nome;
  a.click();
  URL.revokeObjectURL(a.href);
}
