// Calculadora de custos de impressão 3D (FDM) — motor de cálculo puro, sem imports.
// Usado em /makers/calculadora e /admin/calculadora. Valores monetários em euros.

export const MATERIAIS: Record<string, number> = {
  PLA: 1.24, PETG: 1.27, ABS: 1.04, ASA: 1.07, TPU: 1.21, Nylon: 1.14, PC: 1.2, 'PLA-CF': 1.3, 'PETG-CF': 1.3,
}; // densidade g/cm³

export type FilamentoUsado = {
  material: string;
  modo: 'gramas' | 'metros';
  gramas: number;
  metros: number;
  precoBobine: number;
  pesoBobine: number;
};

export type Componente = { nome: string; qtd: number; preco: number };

export type EntradaCalc = {
  pecasPorPlaca: number;
  tempoImpressaoMin: number;      // placa inteira
  quantidade: number;
  filamentos: FilamentoUsado[];
  purgaG: number;
  // impressora
  consumoW: number;
  precoMaquina: number;
  amortMeses: number;
  horasDia: number;
  diasMes: number;
  manutencaoHora: number;
  taxaFalhas: number;             // %
  // geral
  precoKWh: number;
  valorHora: number;
  prepMin: number;                // por placa
  posProcMin: number;             // por peça
  pinturaMin: number;             // por peça
  componentes: Componente[];
  consumiveis: number;
  embalagem: number;
  licenca: number;
  licencaPecas: number;
  modelacao: number;              // por encomenda
  margem: number;                 // %
  comissaoPct: number;
  comissaoFixa: number;
  ivaPct: number;
  envio: number;
  descontos: number[];
  // estimativa sem slicer (lib/estimativaImpressao.ts) — guardados no perfil da impressora
  alturaCamada?: number;          // mm
  enchimentoPct?: number;         // %
  velocidadeMm3s?: number;        // fluxo médio real (mm³/s)
  purgaTrocaG?: number;           // g por troca de cor (AMS)
  tempoTrocaS?: number;           // s por troca de cor (AMS)
  fatorGramas?: number;           // calibração: gramas do slicer ÷ estimativa
  fatorTempo?: number;            // calibração: tempo do slicer ÷ estimativa
};

export type ParteCusto = 'material' | 'energia' | 'maquina' | 'falhas' | 'maoObra' | 'componentes' | 'consumiveis' | 'embalagem' | 'licenca' | 'modelacao';

export type ResultadoCalc = {
  porUnidade: Record<ParteCusto, number>;
  custo: number;
  lucro: number;
  comissao: number;
  iva: number;
  semIVA: number;
  final: number;
  descontos: { pct: number; preco: number; lucro: number }[];
  gramasPorPeca: number;
  minutosPorPeca: number;
  amortHora: number;
  totalEncomenda: number;
};

export function gramasDeMetros(metros: number, material: string, diametroMm = 1.75): number {
  const area = Math.PI * (diametroMm / 2) ** 2; // mm²
  return (metros * 1000 * area / 1000) * (MATERIAIS[material] ?? 1.24);
}

const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);

export function calcular(e: EntradaCalc): ResultadoCalc {
  const n = Math.max(1, Math.round(num(e.pecasPorPlaca) || 1));
  const horas = num(e.tempoImpressaoMin) / 60;

  let materialPlaca = 0, gramasPlaca = 0;
  for (const f of e.filamentos) {
    const g = f.modo === 'metros' ? gramasDeMetros(num(f.metros), f.material) : num(f.gramas);
    materialPlaca += g * (num(f.precoBobine) / (num(f.pesoBobine) || 1000));
    gramasPlaca += g;
  }
  const precoMedioG = gramasPlaca ? materialPlaca / gramasPlaca : 0;
  materialPlaca += num(e.purgaG) * precoMedioG;

  const energiaPlaca = num(e.consumoW) / 1000 * horas * num(e.precoKWh);
  const horasAmort = (num(e.amortMeses) || 12) * (num(e.horasDia) || 8) * (num(e.diasMes) || 25);
  const amortHora = num(e.precoMaquina) / horasAmort;
  const maquinaPlaca = (amortHora + num(e.manutencaoHora)) * horas;
  // uma impressão falhada perde filamento, energia e desgaste
  const falhasPlaca = (materialPlaca + energiaPlaca + maquinaPlaca) * num(e.taxaFalhas) / 100;

  const porUnidade: Record<ParteCusto, number> = {
    material: materialPlaca / n,
    energia: energiaPlaca / n,
    maquina: maquinaPlaca / n,
    falhas: falhasPlaca / n,
    maoObra: (num(e.prepMin) / n + num(e.posProcMin) + num(e.pinturaMin)) / 60 * num(e.valorHora),
    componentes: e.componentes.reduce((s, c) => s + num(c.qtd) * num(c.preco), 0),
    consumiveis: num(e.consumiveis),
    embalagem: num(e.embalagem),
    licenca: num(e.licenca) / (num(e.licencaPecas) || 1),
    modelacao: num(e.modelacao) / (num(e.quantidade) || 1),
  };
  const custo = Object.values(porUnidade).reduce((a, b) => a + b, 0);

  // margem sobre o custo → cobre a comissão da plataforma (% + fixo) → IVA
  const comPct = num(e.comissaoPct) / 100, comFixa = num(e.comissaoFixa), iva = num(e.ivaPct) / 100;
  const comMargem = custo * (1 + num(e.margem) / 100);
  const semIVA = (comMargem + comFixa) / (1 - comPct || 1);
  const final = semIVA * (1 + iva);
  const descontos = (e.descontos.length ? e.descontos : [10, 15, 20]).map(pct => {
    const preco = final * (1 - pct / 100);
    const liquido = (preco / (1 + iva)) * (1 - comPct) - comFixa;
    return { pct, preco, lucro: liquido - custo };
  });
  const qtd = Math.max(1, num(e.quantidade) || 1);
  return {
    porUnidade, custo, lucro: comMargem - custo, comissao: semIVA - comMargem, iva: final - semIVA, semIVA, final, descontos,
    gramasPorPeca: (gramasPlaca + num(e.purgaG)) / n, minutosPorPeca: num(e.tempoImpressaoMin) / n, amortHora,
    totalEncomenda: final * qtd + num(e.envio),
  };
}

// Campos guardados em cada tipo de perfil (tabela prod_calc_perfis, coluna dados).
export const CAMPOS_IMPRESSORA = ['consumoW', 'precoMaquina', 'amortMeses', 'horasDia', 'diasMes', 'manutencaoHora', 'taxaFalhas',
  'alturaCamada', 'enchimentoPct', 'velocidadeMm3s', 'purgaTrocaG', 'tempoTrocaS', 'fatorGramas', 'fatorTempo'] as const;
export const CAMPOS_GERAL = ['precoKWh', 'valorHora', 'prepMin', 'posProcMin', 'embalagem', 'margem', 'comissaoPct', 'comissaoFixa', 'ivaPct'] as const;

export const ENTRADA_INICIAL: EntradaCalc = {
  pecasPorPlaca: 1, tempoImpressaoMin: 120, quantidade: 1,
  filamentos: [{ material: 'PLA', modo: 'gramas', gramas: 25, metros: 0, precoBobine: 20, pesoBobine: 1000 }],
  purgaG: 0,
  consumoW: 120, precoMaquina: 300, amortMeses: 12, horasDia: 8, diasMes: 25, manutencaoHora: 0.05, taxaFalhas: 10,
  precoKWh: 0.2, valorHora: 10, prepMin: 5, posProcMin: 2, pinturaMin: 0,
  componentes: [], consumiveis: 0, embalagem: 0.3, licenca: 0, licencaPecas: 50, modelacao: 0,
  margem: 100, comissaoPct: 0, comissaoFixa: 0, ivaPct: 23, envio: 0, descontos: [10, 15, 20],
  alturaCamada: 0.2, enchimentoPct: 15, velocidadeMm3s: 8, purgaTrocaG: 0.5, tempoTrocaS: 45, fatorGramas: 1, fatorTempo: 1,
};
