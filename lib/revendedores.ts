// Encomendas de Parceiros/Revendedores — cálculo de preços partilhado entre o painel
// (pré-visualização em tempo real) e o servidor (valor que conta). Puro, sem imports de servidor.
//
// Regras:
//  • PVP recomendado = preço da loja (preço da variante, se tiver; ignora promoções).
//  • Preço do parceiro = preço de parceiro fixo do produto, se existir; senão PVP − desconto % do parceiro.
//  • Código de produto: desconto extra só nas linhas dos produtos indicados.
//  • Código de pedido: desconto sobre o subtotal (repartido pelas linhas).
//  • Portes: grátis em pronto pagamento ou com subtotal ≥ limiar (50 € por defeito).
//  • Lucro = PVP total − (subtotal + portes).

export const PRAZOS = ['pronto', '15', '30', '45', '60'] as const;
export type Prazo = typeof PRAZOS[number];

export function prazoLabel(p: string | null | undefined): string {
  if (!p) return '—';
  return p === 'pronto' ? 'Pronto pagamento' : `${p} dias`;
}

export type CodigoParceiro = {
  codigo: string;
  descricao?: string | null;
  tipo: 'percent' | 'valor';
  valor: number;            // % (1–100) ou cêntimos
  ambito: 'pedido' | 'produto';
  produto_ids: string[];
};

export type PortesParceiro = { portes_cents: number; gratis_acima_cents: number | null };

export type LinhaEntrada = { produto_id: string; pvp_cents: number; quantidade: number; parceiro_cents?: number | null };

/** Preço base do parceiro (antes de códigos). */
export function precoBaseParceiro(pvpCents: number, descontoPercent: number, parceiroCents?: number | null) {
  if (parceiroCents != null) return parceiroCents;
  const d = Math.min(100, Math.max(0, descontoPercent || 0));
  return Math.round(pvpCents * (1 - d / 100));
}

export type LinhaCalculada = LinhaEntrada & {
  unit_cents: number;        // preço final por unidade para o parceiro
  total_cents: number;
  pvp_total_cents: number;
  lucro_cents: number;
  codigo_aplicado: boolean;
};

export type ResumoPedido = {
  linhas: LinhaCalculada[];
  pvp_total_cents: number;
  subtotal_sem_codigo_cents: number;
  desconto_codigo_cents: number;
  subtotal_cents: number;
  portes_cents: number;
  portes_gratis_motivo: 'pronto' | 'limiar' | null;
  falta_para_portes_gratis_cents: number | null;
  total_cents: number;
  lucro_cents: number;
  margem_percent: number;    // lucro / PVP
};

export function calcularPedido(
  entradas: LinhaEntrada[],
  descontoPercent: number,
  codigo: CodigoParceiro | null,
  prazo: Prazo | null,
  portes: PortesParceiro,
): ResumoPedido {
  const d = Math.min(100, Math.max(0, descontoPercent || 0));
  const linhas: LinhaCalculada[] = entradas
    .filter(e => e.quantidade > 0)
    .map(e => {
      let unit = precoBaseParceiro(e.pvp_cents, d, e.parceiro_cents);
      let aplicado = false;
      if (codigo?.ambito === 'produto' && codigo.produto_ids.includes(e.produto_id)) {
        unit = codigo.tipo === 'percent'
          ? Math.round(unit * (1 - Math.min(100, codigo.valor) / 100))
          : Math.max(0, unit - codigo.valor);
        aplicado = true;
      }
      return { ...e, unit_cents: unit, total_cents: 0, pvp_total_cents: e.pvp_cents * e.quantidade, lucro_cents: 0, codigo_aplicado: aplicado };
    });

  const semCodigo = linhas.reduce((a, l) => a + precoBaseParceiro(l.pvp_cents, d, l.parceiro_cents) * l.quantidade, 0);
  let subtotal = linhas.reduce((a, l) => a + l.unit_cents * l.quantidade, 0);

  // Código de pedido: reparte o desconto pelas linhas (o preço guardado em cada linha já é o final)
  if (codigo?.ambito === 'pedido' && subtotal > 0) {
    const alvo = codigo.tipo === 'percent'
      ? Math.round(subtotal * Math.min(100, codigo.valor) / 100)
      : Math.min(subtotal, codigo.valor);
    const fator = (subtotal - alvo) / subtotal;
    for (const l of linhas) { l.unit_cents = Math.max(0, Math.round(l.unit_cents * fator)); l.codigo_aplicado = true; }
    subtotal = linhas.reduce((a, l) => a + l.unit_cents * l.quantidade, 0);
  }

  for (const l of linhas) {
    l.total_cents = l.unit_cents * l.quantidade;
    l.lucro_cents = l.pvp_total_cents - l.total_cents;
  }

  const limiar = portes.gratis_acima_cents;
  let portesCents = 0;
  let motivo: ResumoPedido['portes_gratis_motivo'] = null;
  if (linhas.length) {
    if (prazo === 'pronto') motivo = 'pronto';
    else if (limiar != null && subtotal >= limiar) motivo = 'limiar';
    else portesCents = Math.max(0, portes.portes_cents);
  }

  const pvpTotal = linhas.reduce((a, l) => a + l.pvp_total_cents, 0);
  const total = subtotal + portesCents;
  const lucro = pvpTotal - total;
  return {
    linhas,
    pvp_total_cents: pvpTotal,
    subtotal_sem_codigo_cents: semCodigo,
    desconto_codigo_cents: semCodigo - subtotal,
    subtotal_cents: subtotal,
    portes_cents: portesCents,
    portes_gratis_motivo: motivo,
    falta_para_portes_gratis_cents: !motivo && limiar != null && linhas.length ? Math.max(0, limiar - subtotal) : null,
    total_cents: total,
    lucro_cents: lucro,
    margem_percent: pvpTotal > 0 ? Math.round((lucro / pvpTotal) * 1000) / 10 : 0,
  };
}

// ── Estados das encomendas de parceiro ──────────────────────────────────────
export const ESTADOS_PARCEIRO: Record<string, { label: string; cor: string; descricao: string }> = {
  proposta: { label: 'Proposta pedida', cor: '#fbbf24', descricao: 'A aguardar resposta da pp3d.' },
  proposta_respondida: { label: 'Proposta respondida', cor: '#f59e0b', descricao: 'A pp3d respondeu — aceita ou pede nova revisão.' },
  pendente: { label: 'Aguarda pagamento', cor: '#60a5fa', descricao: 'Pronto pagamento por concluir.' },
  submetida: { label: 'Submetida', cor: '#94a3b8', descricao: 'Recebemos o teu pedido.' },
  rececionada: { label: 'Rececionada', cor: '#2dd4bf', descricao: 'A pp3d confirmou a encomenda.' },
  faturada: { label: 'Faturada', cor: '#38bdf8', descricao: 'Fatura emitida.' },
  em_preparacao: { label: 'Em preparação', cor: '#a78bfa', descricao: 'Em produção.' },
  suspensa: { label: 'Suspensa', cor: '#f97316', descricao: 'Encomenda parada — vê o motivo.' },
  enviada: { label: 'Enviada', cor: '#818cf8', descricao: 'A caminho. O prazo de pagamento começa a contar.' },
  entregue: { label: 'Entregue', cor: '#4ade80', descricao: 'Entregue.' },
  cancelada: { label: 'Cancelada', cor: '#f87171', descricao: 'Encomenda cancelada.' },
};

/** Estados que o admin escolhe à mão (por esta ordem). */
export const ESTADOS_ADMIN = ['rececionada', 'faturada', 'em_preparacao', 'suspensa', 'enviada', 'entregue', 'cancelada'] as const;

export type Mensagem = { de: 'parceiro' | 'pp3d'; texto: string; em: string; total_cents?: number | null };

/** Vencimento: data de envio + dias do prazo (null em pronto pagamento). */
export function vencimentoDesde(prazo: string | null | undefined, envio: Date): string | null {
  if (!prazo || prazo === 'pronto') return null;
  const d = new Date(envio);
  d.setDate(d.getDate() + Number(prazo));
  return d.toISOString().slice(0, 10);
}
