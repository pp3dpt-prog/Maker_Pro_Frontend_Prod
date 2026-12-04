// Encomendas de Parceiros/Revendedores — cálculo de preços partilhado entre o painel
// (pré-visualização em tempo real) e o servidor (valor que conta). Puro, sem imports de servidor.
//
// Regras:
//  • PVP recomendado = preço da loja (preço da variante, se tiver; ignora promoções).
//  • Preço do parceiro = PVP − desconto % do parceiro.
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

export type LinhaEntrada = { produto_id: string; pvp_cents: number; quantidade: number };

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
      let unit = Math.round(e.pvp_cents * (1 - d / 100));
      let aplicado = false;
      if (codigo?.ambito === 'produto' && codigo.produto_ids.includes(e.produto_id)) {
        unit = codigo.tipo === 'percent'
          ? Math.round(unit * (1 - Math.min(100, codigo.valor) / 100))
          : Math.max(0, unit - codigo.valor);
        aplicado = true;
      }
      return { ...e, unit_cents: unit, total_cents: 0, pvp_total_cents: e.pvp_cents * e.quantidade, lucro_cents: 0, codigo_aplicado: aplicado };
    });

  const semCodigo = linhas.reduce((a, l) => a + Math.round(l.pvp_cents * (1 - d / 100)) * l.quantidade, 0);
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

/** Data de vencimento (AAAA-MM-DD) a partir de hoje. */
export function dataVencimento(prazo: Prazo, hoje = new Date()): string | null {
  if (prazo === 'pronto') return null;
  const d = new Date(hoje);
  d.setDate(d.getDate() + Number(prazo));
  return d.toISOString().slice(0, 10);
}
