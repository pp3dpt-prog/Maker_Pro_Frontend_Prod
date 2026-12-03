// Estimativa de filamento, tempo e purga SEM slicer, a partir da geometria (triângulos em mm).
// Usada no customizador (cartão de custo ao vivo) e na calculadora (vários STL/3MF de uma vez).
//
// Modelo (aproximado — costuma ficar a 15–25 % do slicer; os fatores de calibração do perfil da
// impressora corrigem o resto):
//   casca     = min(volume, área horizontal × topo/fundo + área vertical × paredes)
//   enchimento= (volume − casca) × enchimento %
//   gramas    = (casca + enchimento) × densidade × fatorGramas
//   tempo     = volume extrudido / velocidade volumétrica × 1,35 (viagens, acelerações)
//               + 1,5 s por camada + trocas de cor × tempo por troca, tudo × fatorTempo
//   trocas    = por camada, nº de cores − 1 (+1 se a camada não tem a cor em que a anterior acabou)
//   purga     = trocas × gramas de purga por troca
// O eixo das camadas é o "eixo" pedido (z nos ficheiros; y no mundo do three.js do customizador).

import { calcular, ENTRADA_INICIAL, MATERIAIS, type EntradaCalc, type ResultadoCalc } from '@/lib/calculadoraCustos';

export type ConfigEstimativa = {
  material: string;          // PLA, PETG… (densidade)
  alturaCamada: number;      // mm
  espessuraCasca: number;    // mm (≈ 2 paredes × 0,42)
  espessuraTopoFundo: number; // mm por face horizontal (média de topo 5 e fundo 3 camadas de 0,2)
  enchimentoPct: number;     // %
  velocidadeMm3s: number;    // fluxo médio real da impressora (mm³/s)
  purgaTrocaG: number;       // g de purga por troca de cor (AMS)
  tempoTrocaS: number;       // s por troca de cor (AMS)
  fatorGramas: number;       // calibração (slicer ÷ estimativa)
  fatorTempo: number;        // calibração (slicer ÷ estimativa)
};

export const ESTIMATIVA_OMISSAO: ConfigEstimativa = {
  material: 'PLA', alturaCamada: 0.2, espessuraCasca: 0.84, espessuraTopoFundo: 0.8, enchimentoPct: 15,
  velocidadeMm3s: 8, purgaTrocaG: 0.5, tempoTrocaS: 45, fatorGramas: 1, fatorTempo: 1,
};

/** Configuração da estimativa a partir de uma EntradaCalc (os campos vêm do perfil da impressora). */
export function configDeEntrada(e: Partial<EntradaCalc>): ConfigEstimativa {
  const n = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : d);
  return {
    material: e.filamentos?.[0]?.material ?? 'PLA',
    alturaCamada: n(e.alturaCamada, ESTIMATIVA_OMISSAO.alturaCamada),
    espessuraCasca: ESTIMATIVA_OMISSAO.espessuraCasca,
    espessuraTopoFundo: ESTIMATIVA_OMISSAO.espessuraTopoFundo,
    enchimentoPct: typeof e.enchimentoPct === 'number' && e.enchimentoPct >= 0 ? Math.min(100, e.enchimentoPct) : ESTIMATIVA_OMISSAO.enchimentoPct,
    velocidadeMm3s: n(e.velocidadeMm3s, ESTIMATIVA_OMISSAO.velocidadeMm3s),
    purgaTrocaG: typeof e.purgaTrocaG === 'number' && e.purgaTrocaG >= 0 ? e.purgaTrocaG : ESTIMATIVA_OMISSAO.purgaTrocaG,
    tempoTrocaS: typeof e.tempoTrocaS === 'number' && e.tempoTrocaS >= 0 ? e.tempoTrocaS : ESTIMATIVA_OMISSAO.tempoTrocaS,
    fatorGramas: n(e.fatorGramas, 1),
    fatorTempo: n(e.fatorTempo, 1),
  };
}

export type PecaMalha = { tri: ArrayLike<number>; cor: string };   // tri: x,y,z × 3 por triângulo
export type Estimativa = {
  gramas: number;                        // sem purga
  porCor: { cor: string; gramas: number }[];
  purgaG: number;
  trocas: number;
  minutos: number;
  camadas: number;
  volumeCm3: number;
  dimensoes: [number, number, number];   // mm (x, y, z no eixo do ficheiro)
};

type Analise = { volume: number; area: number; areaH: number; min: [number, number, number]; max: [number, number, number] };

function analisar(tri: ArrayLike<number>, eixo: number): Analise {
  let v = 0, a = 0, ah = 0, planasTot = 0;
  // faces planas na horizontal por cota: as de baixo e de cima à mesma altura são juntas internas
  // (p.ex. a base do pp3d é feita de várias camadas coladas) e anulam-se, como no slicer
  const planas = new Map<number, number>();
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 8 < tri.length; i += 9) {
    const ax = tri[i], ay = tri[i + 1], az = tri[i + 2];
    const bx = tri[i + 3], by = tri[i + 4], bz = tri[i + 5];
    const cx = tri[i + 6], cy = tri[i + 7], cz = tri[i + 8];
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
    const n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    const len = Math.hypot(n[0], n[1], n[2]);
    a += len / 2;
    if (len > 0 && Math.abs(n[eixo]) > len * 0.9999) {
      const z = Math.round(tri[i + eixo] * 100);
      planas.set(z, (planas.get(z) ?? 0) + n[eixo] / 2);
      planasTot += len / 2;
    } else ah += Math.abs(n[eixo]) / 2;   // projeção das faces inclinadas
    for (const [x, y, z] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
      if (x < min[0]) min[0] = x; if (y < min[1]) min[1] = y; if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x; if (y > max[1]) max[1] = y; if (z > max[2]) max[2] = z;
    }
  }
  let planasNet = 0;
  for (const s of planas.values()) planasNet += Math.abs(s);
  // as juntas internas saem também da área total (não são paredes nem topos reais)
  return { volume: Math.abs(v), area: a - (planasTot - planasNet), areaH: ah + planasNet, min, max };
}

/** eixo das camadas: 2 = z (ficheiros STL/3MF); na cena do three.js depende da pré-visualização. dimensoes = [lado, lado, altura]. */
export function estimarPecas(pecas: PecaMalha[], cfg: ConfigEstimativa = ESTIMATIVA_OMISSAO, eixo: 0 | 1 | 2 = 2): Estimativa | null {
  const an = pecas.map((p) => ({ cor: (p.cor || '#888888').toUpperCase(), a: analisar(p.tri, eixo) })).filter((x) => x.a.volume > 1e-3);
  if (!an.length) return null;
  const dens = MATERIAIS[cfg.material] ?? 1.24;
  const enc = cfg.enchimentoPct / 100;

  const porCorMap = new Map<string, { g: number; faixas: [number, number][] }>();
  let volExtrudido = 0, volume = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { cor, a } of an) {
    const casca = Math.min(a.volume, a.areaH * cfg.espessuraTopoFundo + Math.max(0, a.area - a.areaH) * cfg.espessuraCasca);
    const ext = casca + (a.volume - casca) * enc;
    volExtrudido += ext; volume += a.volume;
    const g = (ext / 1000) * dens * cfg.fatorGramas;
    const c = porCorMap.get(cor) ?? { g: 0, faixas: [] };
    c.g += g; c.faixas.push([a.min[eixo], a.max[eixo]]);
    porCorMap.set(cor, c);
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], a.min[k]); max[k] = Math.max(max[k], a.max[k]); }
  }

  const h = Math.max(0.04, cfg.alturaCamada);
  const altura = max[eixo] - min[eixo];
  const camadas = Math.max(1, Math.ceil(altura / h - 1e-6));
  let trocas = 0;
  const faixas = [...porCorMap.entries()];
  if (faixas.length > 1) {
    // o slicer começa cada camada pela cor em que acabou a anterior
    let ultima: string | null = null;
    for (let l = 0; l < camadas; l++) {
      const zc = min[eixo] + (l + 0.5) * h;
      const aqui = faixas.filter(([, f]) => f.faixas.some(([lo, hi]) => zc > lo && zc < hi)).map(([c]) => c);
      if (!aqui.length) continue;
      const temUltima: boolean = ultima !== null && aqui.includes(ultima);
      trocas += aqui.length - (temUltima || ultima === null ? 1 : 0);
      ultima = temUltima ? aqui.filter((c) => c !== ultima).pop() ?? ultima : aqui[aqui.length - 1];
    }
  }
  const segundos = (volExtrudido / Math.max(0.5, cfg.velocidadeMm3s)) * 1.35 + camadas * 1.5 + trocas * cfg.tempoTrocaS;
  const outros = [0, 1, 2].filter((k) => k !== eixo);
  const dims: [number, number, number] = [max[outros[0]] - min[outros[0]], max[outros[1]] - min[outros[1]], altura];
  return {
    gramas: [...porCorMap.values()].reduce((s, c) => s + c.g, 0),
    porCor: [...porCorMap.entries()].map(([cor, c]) => ({ cor, gramas: c.g })),
    purgaG: trocas * cfg.purgaTrocaG,
    trocas,
    minutos: (segundos / 60) * cfg.fatorTempo,
    camadas,
    volumeCm3: volume / 1000,
    dimensoes: dims,
  };
}

/** Custo e PVP aconselhado: a estimativa aplicada à entrada da calculadora (perfis do utilizador). */
export function custoDaEstimativa(base: EntradaCalc, est: Estimativa, pecasPorPlaca = 1): ResultadoCalc {
  const fil0 = base.filamentos[0] ?? ENTRADA_INICIAL.filamentos[0];
  const e: EntradaCalc = {
    ...base,
    pecasPorPlaca,
    tempoImpressaoMin: est.minutos * pecasPorPlaca,
    filamentos: (est.porCor.length ? est.porCor : [{ cor: '', gramas: est.gramas }]).map((c) => ({
      ...fil0, modo: 'gramas' as const, gramas: c.gramas * pecasPorPlaca, metros: 0,
    })),
    purgaG: est.purgaG * pecasPorPlaca,
  };
  return calcular(e);
}

export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min` : `${Math.max(1, Math.round(m))} min`);
