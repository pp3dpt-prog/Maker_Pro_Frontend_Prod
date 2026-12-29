// Pré-visualização em tempo real do "Suporte para Comando com Nick" (parâmetro escondido
// apoio = "comando") — as mesmas medidas de Maker_Pro_Docker_Prod/templates/suporte_comando.scad
// (cópia em scripts/scad/). Se mudares o .scad, muda também aqui.
//
// Coordenadas como no .scad: x na largura, y para trás, z para cima. Em vez de booleanas 3D, o
// suporte é cortado em fatias de z entre os vértices dos perfis: dentro de cada fatia as faces são
// planas, por isso a malha é exata (só os cantos do encaixe da placa ficam direitos).

import ClipperLib from 'clipper-lib';
import type { Font } from 'three-stdlib';
// @ts-ignore — módulo JS partilhado (extrusão de regiões Clipper em triângulos)
import { fatiasParaTriangulos } from '@/lib/vetorGeom';
import { textoShapes, fatorEscala } from '@/lib/etiquetaMochila';

export const isSuporteComando = (p: Record<string, any> | null | undefined) => !!p && p.apoio === 'comando';
export const CORES_COMANDO = { suporte: '#FFFFFF', placa: '#1E3A8A', nick: '#FFFFFF' };
export const SO_PLACA = 'Só a placa do nick';
export const LARGURA_NICK = 68;   // = ajuste_texto.largura_util no schema

type V2 = [number, number];
const num = (v: unknown, d: number) => (v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
const lim = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

// ── constantes (iguais ao .scad) ──
const SZ = 78, SY = 12, LEAN = (20 * Math.PI) / 180;
const PLACA_W = 76, PLACA_H = 18, PLACA_T = 2.4, RELEVO = 0.8, ENC = 2;
const FA: V2 = [-46, 4], FB: V2 = [-30, 23];
const INC = Math.atan2(FB[1] - FA[1], FB[0] - FA[0]);
const BASE: V2[] = [[-46, 0], [62, 0], [62, 7], [54, 12], [-14, 12], [-26, 23], [-30, 23], [-46, 4]];
const PLANTA: V2[] = [[-42, -46], [42, -46], [50, -38], [50, 44], [32, 62], [-32, 62], [-50, 44], [-50, -38]];

export function medidasComando(p: Record<string, any>) {
  const cmd = String(p.comando ?? 'PS5'), ps5 = cmd === 'PS5', xbox = cmd === 'Xbox', grande = ps5 || xbox;
  return {
    ps5, xbox,
    CW: lim((ps5 ? 40 : xbox ? 38 : 32) + lim(num(p.ajuste_largura, 0), -8, 8), 26, 48),
    PK: lim((ps5 ? 42 : xbox ? 44 : 50) + lim(num(p.ajuste_espessura, 0), -8, 10), 34, 60),
    LIP: grande ? 12 : 14, BH: grande ? 52 : 48,
    CB: lim(num(p.largura_cabo, 15), 10, 18), FO: lim(num(p.folga, 0.25), 0.1, 0.5),
  };
}
type M = ReturnType<typeof medidasComando>;

// ── perfis 2D ──
const lado = (f: number, u: number): V2 => [SY - f * Math.cos(LEAN) + u * Math.sin(LEAN), SZ + f * Math.sin(LEAN) + u * Math.cos(LEAN)];
function canto(a: V2, p: V2, b: V2, r: number): V2[] {
  if (r <= 0) return [p];
  const u = (x: number, y: number): V2 => { const n = Math.hypot(x, y); return [x / n, y / n]; };
  const d1 = u(a[0] - p[0], a[1] - p[1]), d2 = u(b[0] - p[0], b[1] - p[1]);
  if (Math.hypot(d1[0] + d2[0], d1[1] + d2[1]) < 0.01) return [p];   // pontos em linha: nada a arredondar
  const h = Math.acos(lim(d1[0] * d2[0] + d1[1] * d2[1], -1, 1)) / 2, m = u(d1[0] + d2[0], d1[1] + d2[1]);
  const c: V2 = [p[0] + (m[0] * r) / Math.sin(h), p[1] + (m[1] * r) / Math.sin(h)], t = r / Math.tan(h);
  const a1 = Math.atan2(p[1] + d1[1] * t - c[1], p[0] + d1[0] * t - c[0]), a2 = Math.atan2(p[1] + d2[1] * t - c[1], p[0] + d2[0] * t - c[0]);
  const da = ((a2 - a1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return Array.from({ length: 9 }, (_, i) => [c[0] + r * Math.cos(a1 + (da * i) / 8), c[1] + r * Math.sin(a1 + (da * i) / 8)] as V2);
}
const arred = (P: V2[], R: number[]) => P.flatMap((p, i) => canto(P[(i + P.length - 1) % P.length], p, P[(i + 1) % P.length], R[i]));
const perfil = (m: M) => arred(
  [[-16, 6], [30, 6], [23, 46], lado(-8, m.BH - 2), lado(-1, m.BH), lado(0, 0), lado(m.PK, 0), lado(m.PK, m.LIP), lado(m.PK + 5, m.LIP - 1), lado(m.PK + 6, -5), [-7, SZ - 28]],
  [0, 0, 14, 3, 2.5, 4, 4, 2, 2, 4, 12]);
const passagem = () => arred([lado(14, 80), lado(14, 0), [-9, SZ - 22], [-80, SZ - 22], [-80, 180]], [0, 5, 5, 0, 0]);

function curva(P: V2[]): V2[] {   // Catmull-Rom, 8 passos por troço
  const n = P.length, ext = (a: V2, b: V2): V2 => [2 * a[0] - b[0], 2 * a[1] - b[1]];
  const Q = [ext(P[0], P[1]), ...P, ext(P[n - 1], P[n - 2])], out: V2[] = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 8; k++) {
    const t = k / 8, [a, b, c, d] = [Q[i], Q[i + 1], Q[i + 2], Q[i + 3]];
    const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
    out.push([f(0), f(1)]);
  }
  return [...out, P[n - 1]];
}
function meiaFrente(m: M): V2[] {
  const h = m.CW / 2;
  if (m.ps5) return [...curva([[25, 0], [17, 22], [14, 46], [h - 1, SZ - 6], [h, SZ + 12]]), [h - 3, 170]];
  if (m.xbox) return [[26, 0], [14, 40], [h, SZ - 8], [h, SZ + 24], [h - 9, SZ + 56]];
  const P: V2[] = [[24, 0], [13, 36], [h, SZ - 6], [h, 170]];
  return [P[0], ...canto(P[0], P[1], P[2], 30), ...canto(P[1], P[2], P[3], 10), P[3]];
}
function marcaEncosto(m: M): V2[] {
  if (m.ps5) return Array.from({ length: 50 }, (_, i) => { const a = Math.PI + (Math.PI * Math.min(i, 24)) / 24 + (i > 24 ? (Math.PI * (i - 25)) / 24 : 0); return [6.5 * Math.cos(a), SZ + (i > 24 ? 90 : 30) + 6.5 * Math.sin(a)] as V2; });
  if (m.xbox) { const k = Math.min(0, (m.CW - 38) / 2), a = 4 + k / 2, b = 14 + 2 * k; return [[-a, SZ + 32], [a, SZ + 32], [b, SZ + 70], [-b, SZ + 70]]; }
  const r = 17 / 2 / Math.cos(Math.PI / 6);
  return Array.from({ length: 6 }, (_, i) => [r * Math.cos(Math.PI / 6 + (i * Math.PI) / 3), SZ + 27 + r * Math.sin(Math.PI / 6 + (i * Math.PI) / 3)] as V2);
}

// ── Clipper (µm) ──
const ESC = 1000;
type Pt = { X: number; Y: number };
type Path = Pt[];
const poligono = (pts: V2[]): Path => { const p = pts.map(([x, y]) => ({ X: Math.round(x * ESC), Y: Math.round(y * ESC) })); return ClipperLib.Clipper.Orientation(p) ? p : p.reverse(); };
const ret = (x0: number, y0: number, x1: number, y1: number) => poligono([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
function executar(tipo: number, a: Path[], b: Path[]): Path[] {
  if (!a.length) return [];
  const c = new ClipperLib.Clipper(), sol: Path[] = [];
  c.AddPaths(a, ClipperLib.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, ClipperLib.PolyType.ptClip, true);
  c.Execute(tipo, sol, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return sol;
}
const dif = (a: Path[], b: Path[]) => executar(ClipperLib.ClipType.ctDifference, a, b);
const inter = (a: Path[], b: Path[]) => executar(ClipperLib.ClipType.ctIntersection, a, b);

// ── fatias em z ──
type Linha = (z: number) => number;             // limite que varia em linha reta dentro da fatia
type Faixa = { a: Linha; b: Linha };
const alturas = (r: Path[]) => r.flatMap((p) => p.map((q) => q.Y / ESC));
/** Troços [a, b] da região (h, z) à altura zm; válidos em toda a fatia (não há vértices lá dentro). */
function faixas(r: Path[], zm: number): Faixa[] {
  const cruz: { v: number; l: Linha }[] = [];
  for (const p of r) for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length], h0 = p[i].X / ESC, z0 = p[i].Y / ESC, h1 = q.X / ESC, z1 = q.Y / ESC;
    if ((z0 > zm) === (z1 > zm)) continue;
    const l = (z: number) => h0 + ((h1 - h0) * (z - z0)) / (z1 - z0);
    cruz.push({ v: l(zm), l });
  }
  cruz.sort((x, y) => x.v - y.v);
  const out: Faixa[] = [];
  for (let i = 0; i + 1 < cruz.length; i += 2) out.push({ a: cruz[i].l, b: cruz[i + 1].l });
  return out;
}
function camadas(zs: number[]): [number, number][] {
  const s = zs.sort((a, b) => a - b).filter((z, i, l) => i === 0 || z - l[i - 1] > 2e-3);
  return s.slice(1).map((z, i) => [s[i], z]);
}
/** Prisma entre dois polígonos convexos com o mesmo número de vértices (sentido direto). */
function prisma(out: number[], P: V2[], z0: number, Q: V2[], z1: number) {
  const n = P.length;
  for (let i = 1; i + 1 < n; i++) {
    out.push(...P[0], z0, ...P[i + 1], z0, ...P[i], z0);
    out.push(...Q[0], z1, ...Q[i], z1, ...Q[i + 1], z1);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    out.push(...P[i], z0, ...P[j], z0, ...Q[j], z1, ...P[i], z0, ...Q[j], z1, ...Q[i], z1);
  }
}
/** Interseção de duas extrusões: perfil (y, z) ao longo de x com silhueta (x, z) ao longo de y. */
function cruzar(out: number[], yz: Path[], xz: Path[]) {
  for (const [z0, z1] of camadas([...alturas(yz), ...alturas(xz)])) {
    const zm = (z0 + z1) / 2, X = faixas(xz, zm);
    if (!X.length) continue;
    for (const fy of faixas(yz, zm)) for (const fx of X) {
      const r = (z: number): V2[] => [[fx.a(z), fy.a(z)], [fx.b(z), fy.a(z)], [fx.b(z), fy.b(z)], [fx.a(z), fy.b(z)]];
      prisma(out, r(z0), z0, r(z1), z1);
    }
  }
}
const EPS = 2e-3;
/** Perfil (y, z) ao longo de x, limitado à planta convexa Q (x, y). */
function comPlanta(out: number[], yz: Path[], Q: V2[]) {
  // alturas a que o perfil passa por um vértice da planta: aí muda o número de lados
  const extra: number[] = [];
  for (const p of yz) for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length], y0 = p[i].X / ESC, z0 = p[i].Y / ESC, y1 = q.X / ESC, z1 = q.Y / ESC;
    for (const [, y] of Q) if ((y0 - y) * (y1 - y) < 0) extra.push(z0 + ((z1 - z0) * (y - y0)) / (y1 - y0));
  }
  for (const [z0, z1] of camadas([...alturas(yz), ...extra])) {
    const zm = (z0 + z1) / 2;
    for (const f of faixas(yz, zm)) {
      const am = f.a(zm), bm = f.b(zm), vs: ((z: number) => V2)[] = [];
      for (let i = 0; i < Q.length; i++) {
        const p = Q[i], q = Q[(i + 1) % Q.length];
        if (p[1] > am - EPS && p[1] < bm + EPS) vs.push(() => p);
        const cortes = [f.a, f.b].filter((l) => Math.min(p[1], q[1]) < l(zm) - EPS && Math.max(p[1], q[1]) > l(zm) + EPS);
        if (cortes.length === 2 && q[1] < p[1]) cortes.reverse();
        for (const l of cortes) vs.push((z) => { const y = l(z); return [p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]), y]; });
      }
      if (vs.length >= 3) prisma(out, vs.map((v) => v(z0)), z0, vs.map((v) => v(z1)), z1);
    }
  }
}

const tri = (z0: number, z1: number, regiao: Path[]): number[] => (regiao.length ? fatiasParaTriangulos([{ z0, z1, regiao }]) : []);
/** Do plano da placa deitada para a frente inclinada da base (dentro do encaixe). */
function naFrente(t: number[]) {
  const c = Math.cos(INC), s = Math.sin(INC), y0 = (FA[0] + FB[0]) / 2, z0 = (FA[1] + FB[1]) / 2;
  for (let i = 0; i < t.length; i += 3) { const y = t[i + 1], z = t[i + 2] - ENC; t[i + 1] = y0 + y * c - z * s; t[i + 2] = z0 + y * s + z * c; }
  return t;
}

export type PecasComando = { suporte: number[]; placa: number[]; nick: number[] };

/** Peças na posição de uso; com "Só a placa do nick", a placa fica deitada. */
export function construirSuporteComando(p: Record<string, any>, font: Font | null): PecasComando {
  const m = medidasComando(p), out: PecasComando = { suporte: [], placa: [], nick: [] };
  const soPlaca = p.gerar === SO_PLACA, por = (t: number[]) => (soPlaca ? t : naFrente(t));

  if (!soPlaca) {
    const base = [poligono(BASE)], pe = dif([poligono(perfil(m))], base), c = m.CB / 2;
    const d = meiaFrente(m), frente = dif([poligono([...d, ...[...d].reverse().map(([x, z]) => [-x, z] as V2)])], [poligono(marcaEncosto(m))]);
    cruzar(out.suporte, dif(pe, [poligono(passagem())]), inter(frente, [ret(-c, -1, c, 200)]));
    cruzar(out.suporte, pe, inter(frente, [ret(-60, -1, -c, 200)]));
    cruzar(out.suporte, pe, inter(frente, [ret(c, -1, 60, 200)]));
    // base em tiras de x: o encaixe da placa e, à direita, a folga para a unha
    const cava = (h: number) => {
      const y0 = (FA[0] + FB[0]) / 2, z0 = (FA[1] + FB[1]) / 2, co = Math.cos(INC), s = Math.sin(INC);
      return dif(base, [poligono(([[-h, -ENC], [h, -ENC], [h, 20], [-h, 20]] as V2[]).map(([y, z]) => [y0 + y * co - z * s, z0 + y * s + z * co] as V2))]);
    };
    const W = PLACA_W / 2 + m.FO;
    for (const [x0, x1, r] of [[-60, -W, base], [-W, W, cava(PLACA_H / 2 + m.FO)], [W, 43, cava(3.5)], [43, 60, base]] as [number, number, Path[]][]) {
      const Q = inter([poligono(PLANTA)], [ret(x0, -100, x1, 100)])[0];
      if (Q) comPlanta(out.suporte, r, (ClipperLib.Clipper.Orientation(Q) ? Q : [...Q].reverse()).map((q) => [q.X / ESC, q.Y / ESC] as V2));
    }
  }

  const a = PLACA_W / 2, b = PLACA_H / 2;
  out.placa = por(tri(0, PLACA_T, [poligono(arred([[-a, -b], [a, -b], [a, b], [-a, b]], [2, 2, 2, 2]))]));
  const texto = String(p.nick ?? 'NICK');
  if (font && texto.trim()) {
    const tam = lim(num(p.tamanho_nick, 10), 5, 12) * fatorEscala(font, texto, num(p.tamanho_nick, 10), LARGURA_NICK);
    const paths: Path[] = [];
    for (const sh of textoShapes(font, texto, tam, 1, 0, 0)) {
      const e = sh.extractPoints(10), f = e.shape.map((q) => ({ X: Math.round(q.x * ESC), Y: Math.round(q.y * ESC) }));
      if (f.length >= 3) paths.push(ClipperLib.Clipper.Orientation(f) ? f : f.reverse());
      for (const h of e.holes) { const g = h.map((q) => ({ X: Math.round(q.x * ESC), Y: Math.round(q.y * ESC) })); if (g.length >= 3) paths.push(ClipperLib.Clipper.Orientation(g) ? g.reverse() : g); }
    }
    out.nick = por(tri(PLACA_T, PLACA_T + RELEVO, ClipperLib.Clipper.SimplifyPolygons(paths, ClipperLib.PolyFillType.pftNonZero)));
  }
  return out;
}
