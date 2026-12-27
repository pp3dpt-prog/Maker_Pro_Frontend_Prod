// Pré-visualização em tempo real da "Caixa empilhável com etiqueta" (parâmetro escondido
// caixa = "empilhavel") — as mesmas medidas de Maker_Pro_Docker_Prod/templates/caixa_empilhavel.scad
// (cópia em scripts/scad/). Se mudares o .scad, muda também aqui.
//
// Coordenadas como no .scad: x na largura, y para trás a partir da frente, z para cima. Em vez de
// booleanas 3D, a caixa é composta por peças que não se sobrepõem: o pé, a frente e as costas em
// fatias de z; os lados e as divisórias em fatias de x (perfil y-z com a curva).

import ClipperLib from 'clipper-lib';
import type { Font } from 'three-stdlib';
// @ts-ignore — módulo JS partilhado (extrusão de regiões Clipper em triângulos)
import { fatiasParaTriangulos } from '@/lib/vetorGeom';
import { textoShapes, fatorEscala } from '@/lib/etiquetaMochila';

export const isCaixaEmpilhavel = (p: Record<string, any> | null | undefined) => !!p && p.caixa === 'empilhavel';
export const CORES_EMPILHAVEL = { base: '#111111', corpo: '#1E3A8A', etiqueta: '#FFFFFF', texto: '#111111' };
export const SO_ETIQUETA = 'Só a etiqueta';

const num = (v: unknown, d: number) => (v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
const lim = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
type V2 = [number, number];

// ── constantes (iguais ao .scad) ──
const Z_COR = 4, FUNDO = 1.6, CH = 6, TOPO = 0.8, DENTE_Y = 30, DENTE_L = 10, DENTE_H = 1.2;
const LABIO = 1.2, ET = 1.6, RELEVO = 0.6, ATRAS = 1.6, MARG = 2.5, Z_RAN = Z_COR + 1.2;
const ENC = Z_COR - TOPO, Z_ENT = ENC + DENTE_H + 0.3, LX = CH + 1;

// ── Clipper (µm) ──
const ESC = 1000;
type Pt = { X: number; Y: number };
type Path = Pt[];
const P = (x: number, y: number): Pt => ({ X: Math.round(x * ESC), Y: Math.round(y * ESC) });
const poligono = (pts: V2[]): Path => { const p = pts.map(([x, y]) => P(x, y)); return ClipperLib.Clipper.Orientation(p) ? p : p.reverse(); };
/** retângulo de (x0, y0) a (x1, y1) */
const ret = (x0: number, y0: number, x1: number, y1: number): Path => poligono([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
function executar(tipo: number, a: Path[], b: Path[] = []): Path[] {
  const c = new ClipperLib.Clipper();
  if (a.length) c.AddPaths(a, ClipperLib.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, ClipperLib.PolyType.ptClip, true);
  const sol: Path[] = [];
  c.Execute(tipo, sol, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return sol;
}
const uniao = (a: Path[]) => executar(ClipperLib.ClipType.ctUnion, a);
const dif = (a: Path[], b: Path[]) => (b.length && a.length ? executar(ClipperLib.ClipType.ctDifference, a, b) : a);
const inter = (a: Path[], b: Path[]) => (a.length && b.length ? executar(ClipperLib.ClipType.ctIntersection, a, b) : []);
function encolher(paths: Path[], d: number): Path[] {
  const co = new ClipperLib.ClipperOffset(4, 0.02 * ESC);
  co.AddPaths(paths, ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
  const out: Path[] = [];
  co.Execute(out, -d * ESC);
  return out;
}

// ── parâmetros ──
export function medidasEmpilhavel(p: Record<string, any>) {
  const W = lim(num(p.largura, 110), 60, 220), D = lim(num(p.profundidade, 155), 80, 220), H = lim(num(p.altura, 60), 35, 150);
  const HF = lim(num(p.altura_frente, 24), 18, Math.max(18, 0.6 * H));
  const PA = lim(num(p.parede, 2), 1.6, 3), FO = lim(num(p.folga, 0.25), 0.1, 0.5);
  const nDiv = Math.round(lim(num(p.divisorias, 0), 0, 3));
  const TF = LABIO + ET + 2 * FO + ATRAS, A = Z_COR - PA - FO;
  const Y0 = CH + 2, Y1 = Y0 + Math.min(0.8 * (H - HF), D - 45 - Y0);
  return {
    W, D, H, HF, PA, FO, nDiv, TF, A, Y0, Y1, textura: String(p.textura ?? 'Ranhuras'),
    LE: W - 2 * LX - 2 * FO, AE: HF - Z_RAN - 0.3, AV: HF - Z_RAN - 1.5,
    passo: H - ENC,          // quanto a pilha cresce por caixa
  };
}
type M = ReturnType<typeof medidasEmpilhavel>;

const fora = (m: M, z: number) => (z <= m.A ? m.PA + m.FO : Math.max(0, Z_COR - z));
function planta(m: M, r = 0): Path {
  const k = CH - r * (2 - Math.SQRT2), a = r, x = m.W - r, y = m.D - r;
  return poligono([[a + k, a], [x - k, a], [x, a + k], [x, y - k], [x - k, y], [a + k, y], [a, y - k], [a, a + k]]);
}
function perfil(m: M, z0: number, topo: number, y0 = CH, y1 = m.D - CH): Path[] {
  const curva: V2[] = Array.from({ length: 21 }, (_, i) => { const t = i / 20; return [m.Y0 + (m.Y1 - m.Y0) * t, m.HF + ((m.H - m.HF) * (1 - Math.cos(Math.PI * t))) / 2]; });
  return inter([poligono([[0, z0], [0, m.HF], ...curva, [m.D, m.H], [m.D, z0]])], [ret(y0, z0, y1, topo)]);
}
function painel(m: M): Path[] {
  const des: Path[] = [];
  if (m.textura === 'Ranhuras') for (let y = CH + 5; y <= m.D - CH - 5 + 1e-9; y += 5) des.push(ret(y - 1.1, 0, y + 1.1, m.H));
  else if (m.textura === 'Favo de mel') {
    const s = Math.max(9, Math.sqrt((m.D * m.H) / 190)), r = (s - 1.8) / Math.sqrt(3);
    for (let j = 0; j <= Math.ceil(m.H / (s * 0.866)); j++) for (let i = 0; i <= Math.ceil(m.D / s); i++) {
      const cx = (i + (j % 2) / 2) * s, cy = j * s * 0.866;
      des.push(poligono(Array.from({ length: 6 }, (_, q) => { const a = Math.PI / 6 + (q * Math.PI) / 3; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as V2; })));
    }
  }
  if (!des.length) return [];
  return inter(inter(uniao(des), encolher(perfil(m, Z_COR, m.H, 0, m.D), 4)), [ret(CH + 3, 0, m.D - CH - 3, m.H - 6)]);
}

type Fatia = { z0: number; z1: number; regiao: Path[] };
const tri = (f: Fatia[]): number[] => fatiasParaTriangulos(f.filter((x) => x.regiao.length && x.z1 - x.z0 > 1e-6));
/** Fatias em x de regiões (y, z): a troca cíclica dos eixos mantém as normais para fora. */
function triX(f: Fatia[]): number[] {
  const t = tri(f);
  for (let i = 0; i < t.length; i += 3) { const y = t[i], z = t[i + 1], x = t[i + 2]; t[i] = x; t[i + 1] = y; t[i + 2] = z; }
  return t;
}
const juntar = (...ls: number[][]) => { const out: number[] = []; for (const l of ls) for (let i = 0; i < l.length; i++) out.push(l[i]); return out; };

export type PecasEmpilhavel = { base: number[]; corpo: number[]; etiqueta: number[]; texto: number[] };

/** Peças na posição de uso (etiqueta dentro da ranhura). */
export function construirEmpilhavel(p: Record<string, any>, font: Font | null): PecasEmpilhavel {
  const m = medidasEmpilhavel(p);
  const { W, D, H, HF, PA, FO, TF, A } = m;
  const out: PecasEmpilhavel = { base: [], corpo: [], etiqueta: [], texto: [] };

  if (p.gerar !== SO_ETIQUETA) {
    const yd = D - DENTE_Y;
    const entalhes = [ret(-1, yd - DENTE_L / 2 - 0.4, PA + FO, yd + DENTE_L / 2 + 0.4), ret(W - PA - FO, yd - DENTE_L / 2 - 0.4, W + 1, yd + DENTE_L / 2 + 0.4)];
    const pr = 2 * PA + FO, zt = Z_ENT + 1.2, lr = (DENTE_L + 0.8 + 2 * PA) / 2;
    const reforcos = (z: number) => { const x = z < zt ? pr : pr - (z - zt); return x > PA ? [ret(0, yd - lr, x, yd + lr), ret(W - x, yd - lr, W, yd + lr)] : []; };
    const xDiv = Array.from({ length: m.nDiv }, (_, i) => PA + ((W - 2 * PA) * (i + 1)) / (m.nDiv + 1) - 0.6);

    // pé (z = 0 … 4): 2.ª cor
    const baseF: Fatia[] = [];
    const cortesZ = [0, FUNDO, A, ...Array.from({ length: 7 }, (_, i) => A + ((Z_COR - A) * (i + 1)) / 7)].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cortesZ.length; i++) {
      const z0 = cortesZ[i], z1 = cortesZ[i + 1], zm = (z0 + z1) / 2;
      if (z1 - z0 < 1e-4) continue;
      let reg = dif([planta(m, fora(m, zm))], entalhes);
      if (zm > FUNDO) {
        const cav = dif(inter([planta(m, fora(m, zm) + PA)], [ret(0, TF, W, D)]), [...reforcos(zm), ...xDiv.map((x) => ret(x, 0, x + 1.2, D))]);
        reg = dif(reg, cav);
      }
      baseF.push({ z0, z1, regiao: reg });
    }
    out.base = tri(baseF);

    // frente (com a ranhura da etiqueta) e costas (com o bordo chanfrado)
    const anel = dif([planta(m)], inter([planta(m, PA)], [ret(0, TF, W, D)]));
    const frente = inter(anel, [ret(0, 0, W, CH)]), costas = inter(anel, [ret(0, D - CH, W, D)]);
    const zF: Fatia[] = [{ z0: Z_COR, z1: Z_RAN, regiao: frente }];
    const rDedo = Math.min(7, m.AV * 0.6);
    const ranhura = ret(LX, LABIO, W - LX, LABIO + ET + 2 * FO), janela = ret(LX + MARG, -1, W - LX - MARG, LABIO + 0.01);
    zF.push({ z0: Z_RAN, z1: Z_RAN + 1.5, regiao: dif(frente, [ranhura]) });
    const zd = [Z_RAN + 1.5, ...Array.from({ length: 9 }, (_, i) => HF - rDedo * Math.cos((i * Math.PI) / 16))].filter((z) => z >= Z_RAN + 1.5);
    for (let i = 0; i + 1 < zd.length; i++) {
      const h = HF - (zd[i] + zd[i + 1]) / 2, meia = h < rDedo && i > 0 ? Math.sqrt(rDedo * rDedo - h * h) : 0;
      zF.push({ z0: zd[i], z1: zd[i + 1], regiao: dif(frente, [ranhura, janela, ...(meia > 0 ? [ret(W / 2 - meia, LABIO + ET, W / 2 + meia, TF + 2)] : [])]) });
    }
    const c = PA - TOPO, n = 4;
    zF.push({ z0: Z_COR, z1: H - c, regiao: costas });
    for (let i = 0; i < n; i++) zF.push({ z0: H - c + (c * i) / n, z1: H - c + (c * (i + 1)) / n, regiao: dif(inter([planta(m)], [ret(0, D - CH, W, D)]), [planta(m, PA - (c * (i + 0.5)) / n)]) });
    // reforços por dentro, à volta dos entalhes
    const lados = [ret(0, 0, PA, D), ret(W - PA, 0, W, D)];
    const topoR = zt + pr - PA;
    for (const [z0, z1] of [[Z_COR, Z_ENT], [Z_ENT, zt], ...Array.from({ length: 4 }, (_, i) => [zt + ((topoR - zt) * i) / 4, zt + ((topoR - zt) * (i + 1)) / 4])])
      zF.push({ z0, z1, regiao: dif(reforcos((z0 + z1) / 2), z1 <= Z_ENT + 1e-6 ? [...lados, ...entalhes] : lados) });

    // lados: perfil com a curva, desenho por fora, chanfro no bordo, dente e entalhe
    const denteP = poligono([[yd - DENTE_L / 2, H - c - 0.5], [yd + DENTE_L / 2, H - c - 0.5], [yd + DENTE_L / 2, H], [yd + DENTE_L / 2 - 1, H + DENTE_H], [yd - DENTE_L / 2 + 1, H + DENTE_H], [yd - DENTE_L / 2, H]]);
    const entP = ret(yd - DENTE_L / 2 - 0.4, 0, yd + DENTE_L / 2 + 0.4, Z_ENT);
    const cheio = perfil(m, Z_COR, H), pai = painel(m);
    const lado = (topo: number, menos: Path[] = []) => dif(uniao([...(topo < H ? inter(cheio, [ret(0, 0, D, topo)]) : cheio), denteP]), [entP, ...menos]);
    const espessuras: { a: number; b: number; reg: Path[] }[] = [{ a: 0, b: 0.6, reg: lado(H, pai) }, { a: 0.6, b: TOPO, reg: lado(H) }];
    for (let i = 0; i < n; i++) espessuras.push({ a: TOPO + (c * i) / n, b: TOPO + (c * (i + 1)) / n, reg: lado(H - (c * (i + 0.5)) / n) });
    const xF: Fatia[] = espessuras.flatMap(({ a, b, reg }) => [{ z0: a, z1: b, regiao: reg }, { z0: W - b, z1: W - a, regiao: reg }]);
    const divP = perfil(m, Z_COR, H - ENC - 0.8, TF, D - PA);
    for (const x of xDiv) xF.push({ z0: x, z1: x + 1.2, regiao: divP });
    out.corpo = juntar(tri(zF), triX(xF));
  }

  // etiqueta e texto: (x, y) da etiqueta deitada → em pé na ranhura, virada para a frente
  const pe = (t: number[]) => { for (let i = 0; i < t.length; i += 3) { const y = t[i + 1], z = t[i + 2]; t[i] += LX + FO; t[i + 1] = LABIO + ET + FO - z; t[i + 2] = y + Z_RAN; } return t; };
  const { LE, AE, AV } = m;
  out.etiqueta = pe(tri([{ z0: 0, z1: ET, regiao: [poligono([[1, 0], [LE - 1, 0], [LE, 1], [LE, AE - 1], [LE - 1, AE], [1, AE], [0, AE - 1], [0, 1]])] }]));
  const texto = String(p.texto ?? 'Parafusos');
  if (font && texto.trim()) {
    const pedido = lim(num(p.tamanho_texto, 9), 4, 30);
    const tam = Math.min(pedido * fatorEscala(font, texto, num(p.tamanho_texto, 9), W - 23), 0.62 * AV);   // W − 23: ajuste_texto no schema
    const paths: Path[] = [];
    for (const sh of textoShapes(font, texto, tam, 1, LE / 2, AE - AV / 2 + 0.15)) {
      const e = sh.extractPoints(10);
      const f = e.shape.map((q) => P(q.x, q.y));
      if (f.length >= 3) paths.push(ClipperLib.Clipper.Orientation(f) ? f : f.reverse());
      for (const h of e.holes) { const b = h.map((q) => P(q.x, q.y)); if (b.length >= 3) paths.push(ClipperLib.Clipper.Orientation(b) ? b.reverse() : b); }
    }
    out.texto = pe(tri([{ z0: ET, z1: ET + RELEVO, regiao: ClipperLib.Clipper.SimplifyPolygons(paths, ClipperLib.PolyFillType.pftNonZero) }]));
  }
  return out;
}
