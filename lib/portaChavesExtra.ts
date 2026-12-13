// Pré-visualização em tempo real de mais porta-chaves (parâmetro escondido porta_chaves):
//   "imagem_texto" → porta_chaves_imagem_texto  (imagem nas próprias cores + até 2 linhas de texto por cima)
//   "frente_verso" → porta_chaves_frente_verso  (o mesmo, com outra imagem e outros textos no verso)
//   "camisola"     → porta_chaves_camisola      (camisola de futebol às listras com nome e número)
// Templates em prod_designs (scad_template). As mesmas fórmulas: formas 2D (Clipper) extrudidas.
// Se mudares um .scad, muda também aqui.
// Coordenadas como no .scad (deitado na mesa, z para cima). Cada peça leva o nome da parte do 3MF.

import ClipperLib from 'clipper-lib';
import type { Font } from 'three-stdlib';
// @ts-ignore — módulo JS partilhado (extrusão de regiões Clipper em triângulos)
import { fatiasParaTriangulos } from '@/lib/vetorGeom';
import { textoShapes, fatorEscala } from '@/lib/etiquetaMochila';

export type ModeloPortaChavesExtra = 'imagem_texto' | 'frente_verso' | 'camisola';
const MODELOS: Record<string, ModeloPortaChavesExtra> = { imagem_texto: 'imagem_texto', frente_verso: 'frente_verso', camisola: 'camisola' };
export const modeloPortaChavesExtra = (p: Record<string, any> | null | undefined): ModeloPortaChavesExtra | null =>
  (p && MODELOS[String(p.porta_chaves)]) || null;

const AMS = 'AMS (3MF multicor)';
const num = (v: unknown, d: number) => (v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const str = (v: unknown, d: string) => (v === undefined || v === null ? d : String(v));
type V2 = [number, number];

// ── Clipper (µm) ──
const ESC = 1000;
export type Pt = { X: number; Y: number };
export type Path = Pt[];
const P = (x: number, y: number): Pt => ({ X: Math.round(x * ESC), Y: Math.round(y * ESC) });
const poligono = (pts: V2[], buraco = false): Path => { const p = pts.map(([x, y]) => P(x, y)); return ClipperLib.Clipper.Orientation(p) !== buraco ? p : p.reverse(); };
const ret = (x: number, y: number, w: number, h: number): Path => poligono([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
const circ = (cx: number, cy: number, r: number, n = 48): V2[] => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)] as V2);
const circulo = (cx: number, cy: number, r: number, n = 48): Path => poligono(circ(cx, cy, r, n));
function executar(tipo: number, a: Path[], b: Path[] = []): Path[] {
  const c = new ClipperLib.Clipper();
  if (a.length) c.AddPaths(a, ClipperLib.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, ClipperLib.PolyType.ptClip, true);
  const sol: Path[] = [];
  c.Execute(tipo, sol, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return sol;
}
const uniao = (a: Path[]) => (a.length ? executar(ClipperLib.ClipType.ctUnion, a) : []);
const diferenca = (a: Path[], b: Path[]) => (b.length && a.length ? executar(ClipperLib.ClipType.ctDifference, a, b) : a);
const intersecao = (a: Path[], b: Path[]) => (a.length && b.length ? executar(ClipperLib.ClipType.ctIntersection, a, b) : []);
function offset(paths: Path[], d: number): Path[] {
  if (!paths.length) return [];
  const co = new ClipperLib.ClipperOffset(2, 0.02 * ESC);
  co.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const out: Path[] = [];
  co.Execute(out, d * ESC);
  return out;
}
function hull(...grupos: V2[][]): Path {
  const pts = grupos.flat().slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: V2, a: V2, b: V2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: V2[] = [], hi: V2[] = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  return poligono([...lo.slice(0, -1), ...hi.slice(0, -1)]);
}
const transformar = (paths: Path[], f: (x: number, y: number) => V2): Path[] =>
  paths.map((p) => { const q = p.map((pt) => { const [x, y] = f(pt.X / ESC, pt.Y / ESC); return P(x, y); }); return ClipperLib.Clipper.Orientation(q) === ClipperLib.Clipper.Orientation(p) ? q : q.reverse(); });
const mover = (reg: Path[], dx: number, dy: number) => transformar(reg, (x, y) => [x + dx, y + dy]);
function bbox(paths: Path[]) {
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  for (const path of paths) for (const pt of path) {
    const x = pt.X / ESC, y = pt.Y / ESC;
    if (x < xmin) xmin = x; if (x > xmax) xmax = x;
    if (y < ymin) ymin = y; if (y > ymax) ymax = y;
  }
  return { xmin, xmax, ymin, ymax };
}
function extrudir(regiao: Path[], z0: number, z1: number): number[] {
  if (!regiao.length || z1 - z0 < 1e-6) return [];
  return fatiasParaTriangulos([{ z0, z1, regiao }]);
}
// texto centrado (halign/valign = "center" do OpenSCAD), com o tamanho já multiplicado
function textoCentro(font: Font, txt: string, size: number): Path[] {
  if (!txt) return [];
  const paths: Path[] = [];
  for (const sh of textoShapes(font, txt, size, 1, 0, 0)) {
    const ext = sh.extractPoints(10);
    const fora = ext.shape.map((q) => P(q.x, q.y));
    if (fora.length >= 3) paths.push(ClipperLib.Clipper.Orientation(fora) ? fora : fora.reverse());
    for (const h of ext.holes) { const b = h.map((q) => P(q.x, q.y)); if (b.length >= 3) paths.push(ClipperLib.Clipper.Orientation(b) ? b.reverse() : b); }
  }
  return ClipperLib.Clipper.SimplifyPolygons(paths, ClipperLib.PolyFillType.pftNonZero);
}

// "Fundo todo fechado" (buracos_base): a base tapa os buracos do meio da silhueta — como _fechado(),
// imagem_cheia2d() e texto_cheio2d() nos .scad: a imagem fechada com a margem (R = margem + 1,5) e sem
// buracos, incluindo os que se formam entre partes soltas (no servidor: lib/baseFechada.js →
// img_base_pts), e cada linha de texto fechada com +t/−t (t = 0,25 × tamanho)
const fechadoBase = (p: Record<string, any>) => str(p.buracos_base, 'Seguir o contorno (com buracos)') === 'Fundo todo fechado';
const preencher = (reg: Path[]) => uniao(reg.filter((q) => ClipperLib.Clipper.Area(q) > 0));
const imagemCheia = (reg: Path[], R: number) => (reg.length ? preencher(offset(offset(reg, R), -R)) : []);
const textoCheio = (reg: Path[], size: number) => (reg.length ? offset(offset(reg, 0.25 * size), -0.25 * size) : []);

// Imagem / texto "Em relevo" ou "À face" (embutidos na base) — como ZI0 / ZI1 / ZT1 nos .scad
function alturas(p: Record<string, any>, eb: number, ri: number, rt: number) {
  const imgRel = str(p.relevo_imagem_modo, 'Em relevo') !== 'À face';
  const txtRel = str(p.relevo_texto_modo, 'Em relevo') !== 'À face';
  const ci = Math.min(lim(num(p.profundidade_embutido, 0.6), 0.2, 1.6), eb - 0.8);
  const zi0 = imgRel ? eb : eb - ci, zi1 = imgRel ? eb + ri : eb;
  return { imgRel, ci, zi0, zi1, zt1: txtRel ? zi1 + rt : zi1 };
}

// ══ Imagem com texto por cima (porta_chaves_imagem_texto.scad) ══
export const imagemPCIT = (p: Record<string, any>) => (typeof p.imagem === 'string' && p.imagem.startsWith('uploads/') ? p.imagem : '');
export const larguraImagemPCIT = (p: Record<string, any>) => lim(num(p.largura_imagem, 40), 15, 80);
/** Nº de cores pedidas ao vetorizador (como lib/logo.js): com "Cores da imagem" vetoriza a cores
 *  (mesmo sem AMS — aí a imagem sai numa cor, a união das cores); com "Uma cor", a silhueta (1). */
export const numCoresPCIT = (p: Record<string, any>) =>
  str(p.cores_imagem, 'Cores da imagem') === 'Cores da imagem' ? lim(Math.round(num(p.num_cores, 4)), 2, 6) : 1;
export const temTextoPCIT = (p: Record<string, any>) => !!(str(p.texto_1, '') || str(p.texto_2, ''));

export type ImagemPCIT = { uniao: Path[]; cores: { regiao: Path[]; hex: string }[] } | null;
export type PecasPCIT = {
  base: number[]; imagem: number[]; cores: { tri: number[]; hex: string }[];
  texto_1: number[]; texto_2: number[]; contorno: number[];
};

export function construirImagemTexto(p: Record<string, any>, font: Font | null, img: ImagemPCIT): PecasPCIT {
  const eb = lim(num(p.espessura_base, 2), 1.2, 5), ri = lim(num(p.relevo_imagem, 0.8), 0.4, 3), rt = lim(num(p.relevo_texto, 0.6), 0.2, 3);
  const forma = str(p.forma, 'Contorno da imagem'), argola = str(p.argola, 'Em cima') === 'Em cima';
  const semCont = forma === 'Sem contorno (só a imagem)';   // base = a própria silhueta, sem margem
  const marg = semCont ? 0 : lim(num(p.margem, 2.5), 0.8, 8), furo = lim(num(p.furo_d, 4.5), 3, 8);
  const cont = str(p.contorno_texto, 'Sem contorno') === 'Com contorno', lc = lim(num(p.largura_contorno, 0.8), 0.4, 2);
  const ams = str(p.impressao, AMS) === AMS;
  const multi = ams && str(p.cores_imagem, 'Cores da imagem') === 'Cores da imagem' && !!img?.cores?.length;
  const L = larguraImagemPCIT(p);

  const sil = img?.uniao ?? [];
  const bb = bbox(sil);
  const tem = sil.length > 0 && Number.isFinite(bb.xmin);
  const xmin = tem ? bb.xmin : -L / 2, xmax = tem ? bb.xmax : L / 2, ymin = tem ? bb.ymin : -15, ymax = tem ? bb.ymax : 15;
  const cx = (xmin + xmax) / 2;

  // textos (o servidor encolhe-os para caberem em largura_imagem - 2, lib/textFit.js)
  const linhas = [1, 2].map((i) => {
    const txt = str(p[`texto_${i}`], '');
    const tam = lim(num(p[`tamanho_texto_${i}`], i === 1 ? 6 : 12), 2, 30);
    const pos = lim(num(p[`posicao_texto_${i}`], i === 1 ? 80 : 30), -20, 120);
    const ty = ymin + ((ymax - ymin) * pos) / 100;
    const esc = txt && font ? Math.max(0.05, Math.min(1, fatorEscala(font, txt, tam, L - 2))) : 1;
    const size = tam * esc;
    return {
      ativo: txt.length > 0, ty, size,
      reg: txt && font ? mover(textoCentro(font, txt, size), cx, ty) : [],
    };
  });
  const textos = uniao(linhas.flatMap((l) => l.reg));
  const area = cont ? offset(textos, lc) : textos;
  const contorno2d = cont ? diferenca(offset(textos, lc), textos) : [];

  const topo = Math.max(ymax, ...linhas.map((l) => (l.ativo ? l.ty + l.size * 0.75 + (cont ? lc : 0) : -1e6))) + marg;
  const fundo = Math.min(ymin, ...linhas.map((l) => (l.ativo ? l.ty - l.size * 0.75 - (cont ? lc : 0) : 1e6))) - marg;
  const w = xmax - xmin + 2 * marg, h = topo - fundo, ym = (topo + fundo) / 2;

  const conteudo = uniao([...sil, ...area]);
  // silhueta que dá forma à base (com ou sem os buracos do meio)
  const cheios = uniao(linhas.map((l) => textoCheio(l.reg, l.size)).flat());
  const silBase = fechadoBase(p) ? uniao([...imagemCheia(sil, marg + 1.5), ...(cont ? offset(cheios, lc) : cheios)]) : conteudo;
  const formas: Path[] = semCont ? silBase : offset(offset(silBase, marg + 1.5), -1.5);
  if (semCont) { /* só a silhueta */ }
  else if (forma === 'Retângulo arredondado') formas.push(...offset([ret(cx - Math.max(1, w - 6) / 2, ym - Math.max(1, h - 6) / 2, Math.max(1, w - 6), Math.max(1, h - 6))], 3));
  else if (forma === 'Círculo') formas.push(circulo(cx, ym, Math.max(w, h, 0.9 * Math.hypot(w, h)) / 2, 96));

  // sem contorno, a argola vai por cima do ponto mais alto da imagem (se o texto não for mais alto) — como no .scad
  const topoTxt = Math.max(...linhas.map((l) => (l.ativo ? l.ty + l.size * 0.75 + (cont ? lc : 0) : -1e6)));
  let xF = cx;
  if (semCont && tem && ymax >= topoTxt) {
    const xs = sil.flat().filter((q) => q.Y / ESC >= ymax - 0.05).map((q) => q.X / ESC);
    if (xs.length) xF = (Math.min(...xs) + Math.max(...xs)) / 2;
  }
  const rAba = furo / 2 + 2.2, yFuro = topo + furo / 2 + (semCont ? 0.3 : 0.8);
  // com "Fundo todo fechado" a aba desce até ao meio da base (tapa o espaço entre a aba e o topo da imagem) — _y_aba() no .scad
  const ab = semCont ? 1.2 : rAba, yAb0 = topo - marg - (semCont ? 2 : 1), yAb = fechadoBase(p) ? Math.min(yAb0, ym) : yAb0;
  const aba = argola ? [hull(circ(xF, yFuro, rAba), [[xF - ab, yAb], [xF + ab, yAb]])] : [];
  const furo2d = argola ? [circulo(xF, yFuro, furo / 2, 40)] : [];
  const base2d = diferenca(uniao([...formas, ...aba]), furo2d);

  const z1 = eb, { imgRel, zi0, zi1, zt1 } = alturas(p, eb, ri, rt);
  const recorte = [...area, ...furo2d];
  return {
    base: imgRel ? extrudir(base2d, 0, z1) : [...extrudir(base2d, 0, zi0), ...extrudir(diferenca(base2d, conteudo), zi0, z1)],
    imagem: tem && !multi ? extrudir(diferenca(sil, recorte), zi0, zi1) : [],
    cores: multi ? img!.cores.map((c) => ({ tri: extrudir(diferenca(c.regiao, recorte), zi0, zi1), hex: c.hex })) : [],
    texto_1: extrudir(diferenca(linhas[0].reg, furo2d), zi0, zt1),
    texto_2: extrudir(diferenca(linhas[1].reg, furo2d), zi0, zt1),
    contorno: extrudir(diferenca(contorno2d, furo2d), zi0, zt1),
  };
}

// ══ Camisola de futebol às listras (porta_chaves_camisola.scad) ══
const CAMISOLA: V2[] = [[-14, 0], [14, 0], [14, 26], [19, 23], [25, 32], [16, 40], [6, 40], [0, 37.5],
  [-6, 40], [-16, 40], [-25, 32], [-19, 23], [-14, 26]];
export const temTextoCamisola = (p: Record<string, any>) => !!(str(p.nome, '') || str(p.numero, ''));
export type PecasCamisola = { cor_1: number[]; cor_2: number[]; texto: number[] };

export function construirCamisola(p: Record<string, any>, font: Font | null): PecasCamisola {
  const ams = str(p.impressao, AMS) === AMS;
  const L = lim(num(p.largura, 50), 30, 90), s = L / 50, T = lim(num(p.espessura, 4), 2.4, 6);
  const CC = ams ? 0.6 : 0, RT = 0.6, NL = Math.round(lim(num(p.n_listras, 9), 3, 15)), W = L / NL;
  const fur = lim(num(p.furo_d, 4.5), 3, 8);
  const c1Centro = str(p.centro, 'Cor 1') === 'Cor 1';
  const sim = (v: unknown) => str(v, 'Sim') === 'Sim';

  const contorno = diferenca(
    uniao([poligono(CAMISOLA.map(([x, y]) => [x * s, y * s] as V2)), circulo(0, 41 * s, 4.8 * s)]),
    [circulo(0, 41 * s, fur / 2, 40)],
  );
  const eC1 = (i: number) => (Math.abs(i - (NL - 1) / 2) % 2 < 0.5) === c1Centro;
  const listras = (c1: boolean) => intersecao(contorno, Array.from({ length: NL }, (_, i) => i).filter((i) => eC1(i) === c1).map((i) => ret(-L / 2 + i * W, -5, W + 0.001, 60 * s)));
  const face = (com: boolean, c1: boolean): Path[] => (com ? listras(c1) : c1 ? contorno : []);

  const nome = str(p.nome, ''), numero = str(p.numero, '');
  const tn = lim(num(p.tamanho_nome, 5), 2, 12), tu = lim(num(p.tamanho_numero, 16), 6, 24);
  let texto: Path[] = [];
  if (font) {
    const en = nome ? Math.max(0.05, Math.min(1, fatorEscala(font, nome, tn, 26))) : 1;
    const eu = numero ? Math.max(0.05, Math.min(1, fatorEscala(font, numero, tu, 26))) : 1;
    texto = intersecao(contorno, uniao([
      ...mover(textoCentro(font, nome, tn * s * en), 0, 30.5 * s),
      ...mover(textoCentro(font, numero, tu * s * eu), 0, 14 * s),
    ]));
  }
  const frente = sim(p.listras_frente), costas = sim(p.listras_costas);
  if (!ams) return { cor_1: extrudir(contorno, 0, T), cor_2: [], texto: extrudir(texto, T, T + RT) };
  return {
    cor_1: [...extrudir(face(frente, true), 0, CC), ...extrudir(diferenca(face(costas, true), texto), T - CC, T)],
    cor_2: [...extrudir(contorno, CC, T - CC), ...extrudir(face(frente, false), 0, CC), ...extrudir(diferenca(face(costas, false), texto), T - CC, T)],
    texto: extrudir(texto, T - CC, T),
  };
}

// ══ Imagem e texto — FRENTE E VERSO (porta_chaves_frente_verso.scad) ══
// Frente (topo) como construirImagemTexto; verso (virado para a cama) com a imagem e o texto
// embutidos à face (profundidade_verso), espelhados em X. Sem AMS o verso fica gravado: a imagem
// em rebaixo com o texto em "ou exclusivo".
export const imagemVersoFV = (p: Record<string, any>) => (typeof p.imagem_verso === 'string' && p.imagem_verso.startsWith('uploads/') ? p.imagem_verso : '');
export const numCoresVersoFV = (p: Record<string, any>) =>
  str(p.cores_imagem_verso, 'Cores da imagem') === 'Cores da imagem' ? lim(Math.round(num(p.num_cores_verso, 4)), 2, 6) : 1;
export const temTextoFV = (p: Record<string, any>) => ['texto_1', 'texto_2', 'verso_texto_1', 'verso_texto_2'].some((k) => !!str(p[k], ''));

export type PecasFV = PecasPCIT & {
  verso_imagem: number[]; verso_cores: { tri: number[]; hex: string }[];
  verso_texto_1: number[]; verso_texto_2: number[]; verso_contorno: number[];
};

type Face = {
  ativa: boolean; sil: Path[]; cores: { regiao: Path[]; hex: string }[]; multi: boolean;
  xmin: number; xmax: number; ymin: number; ymax: number;
  linhas: { ativo: boolean; ty: number; size: number; reg: Path[] }[];
  textos: Path[]; area: Path[]; contorno: Path[]; topo: number; fundo: number;
  silBase: Path[];   // silhueta que dá forma à base (sem os buracos do meio com "Fundo todo fechado")
};
function face(p: Record<string, any>, font: Font | null, img: ImagemPCIT, verso: boolean): Face {
  const cont = str(p.contorno_texto, 'Sem contorno') === 'Com contorno', lc = lim(num(p.largura_contorno, 0.8), 0.4, 2);
  const ams = str(p.impressao, AMS) === AMS;
  const L = larguraImagemPCIT(p);
  const multi = ams && str(verso ? p.cores_imagem_verso : p.cores_imagem, 'Cores da imagem') === 'Cores da imagem' && !!img?.cores?.length;
  const sil = img?.uniao ?? [];
  const bb = bbox(sil);
  const tem = sil.length > 0 && Number.isFinite(bb.xmin);
  const xmin = tem ? bb.xmin : -L / 2, xmax = tem ? bb.xmax : L / 2, ymin = tem ? bb.ymin : -15, ymax = tem ? bb.ymax : 15;
  const cx = (xmin + xmax) / 2;
  const k = (n: number, base: string) => (verso ? `${base.replace('texto', 'verso_texto')}` : base).replace('#', String(n));
  const linhas = [1, 2].map((n) => {
    const txt = str(p[k(n, 'texto_#')], '');
    const tam = lim(num(p[k(n, 'tamanho_texto_#')], n === 1 ? 6 : 12), 2, 30);
    const pos = lim(num(p[k(n, 'posicao_texto_#')], n === 1 ? 80 : 30), -20, 120);
    const ty = ymin + ((ymax - ymin) * pos) / 100;
    const esc = txt && font ? Math.max(0.05, Math.min(1, fatorEscala(font, txt, tam, L - 2))) : 1;
    const size = tam * esc;
    return { ativo: txt.length > 0, ty, size, reg: txt && font ? mover(textoCentro(font, txt, size), cx, ty) : [] };
  });
  const textos = uniao(linhas.flatMap((l) => l.reg));
  const area = cont ? offset(textos, lc) : textos;
  const contorno = cont ? diferenca(offset(textos, lc), textos) : [];
  const topo = Math.max(ymax, ...linhas.map((l) => (l.ativo ? l.ty + l.size * 0.75 + (cont ? lc : 0) : -1e6)));
  const fundo = Math.min(ymin, ...linhas.map((l) => (l.ativo ? l.ty - l.size * 0.75 - (cont ? lc : 0) : 1e6)));
  const ativa = !verso || tem || linhas.some((l) => l.ativo);
  const cheios = uniao(linhas.map((l) => textoCheio(l.reg, l.size)).flat());
  const silBase = fechadoBase(p) ? uniao([...imagemCheia(sil, lim(num(p.margem, 2.5), 0.8, 8) + 1.5), ...(cont ? offset(cheios, lc) : cheios)]) : uniao([...sil, ...area]);
  return { ativa, sil, cores: img?.cores ?? [], multi, xmin, xmax, ymin, ymax, linhas, textos, area, contorno, topo, fundo, silBase };
}
const espelhar = (reg: Path[]) => transformar(reg, (x, y) => [-x, y]);

export function construirFrenteVerso(p: Record<string, any>, font: Font | null, imgF: ImagemPCIT, imgV: ImagemPCIT): PecasFV {
  const eb = lim(num(p.espessura_base, 2.4), 1.6, 5), ri = lim(num(p.relevo_imagem, 0.8), 0.4, 3), rt = lim(num(p.relevo_texto, 0.6), 0.2, 3);
  const { imgRel, ci, zi0, zi1, zt1 } = alturas(p, eb, ri, rt);
  const dv = Math.min(lim(num(p.profundidade_verso, 0.6), 0.2, 1.6), eb - 0.8 - (imgRel ? 0 : ci));
  const marg = lim(num(p.margem, 2.5), 0.8, 8), furo = lim(num(p.furo_d, 4.5), 3, 8);
  const forma = str(p.forma, 'Contorno da imagem'), argola = str(p.argola, 'Em cima') === 'Em cima';
  const ams = str(p.impressao, AMS) === AMS;
  const F = face(p, font, imgF, false), V = face(p, font, imgV, true);

  const xmin = V.ativa ? Math.min(F.xmin, -V.xmax) : F.xmin, xmax = V.ativa ? Math.max(F.xmax, -V.xmin) : F.xmax;
  const cx = (xmin + xmax) / 2;
  const topo = (V.ativa ? Math.max(F.topo, V.topo) : F.topo) + marg;
  const fundo = (V.ativa ? Math.min(F.fundo, V.fundo) : F.fundo) - marg;
  const w = xmax - xmin + 2 * marg, h = topo - fundo, ym = (topo + fundo) / 2;

  const formas: Path[] = offset(offset(uniao([...F.silBase, ...espelhar(V.silBase)]), marg + 1.5), -1.5);
  if (forma === 'Retângulo arredondado') formas.push(...offset([ret(cx - Math.max(1, w - 6) / 2, ym - Math.max(1, h - 6) / 2, Math.max(1, w - 6), Math.max(1, h - 6))], 3));
  else if (forma === 'Círculo') formas.push(circulo(cx, ym, Math.max(w, h, 0.9 * Math.hypot(w, h)) / 2, 96));
  const rAba = furo / 2 + 2.2, yFuro = topo + furo / 2 + 0.8;
  const yAb = fechadoBase(p) ? Math.min(topo - marg - 1, ym) : topo - marg - 1;   // _y_aba() no .scad
  const aba = argola ? [hull(circ(cx, yFuro, rAba), [[cx - rAba, yAb], [cx + rAba, yAb]])] : [];
  const furo2d = argola ? [circulo(cx, yFuro, furo / 2, 40)] : [];
  const base2d = diferenca(uniao([...formas, ...aba]), furo2d);

  // verso na base: com AMS imagem + texto (cheios); sem AMS gravado (imagem XOR texto)
  const verso2d = espelhar(ams
    ? uniao([...V.sil, ...V.area])
    : uniao([...diferenca(V.sil, V.textos), ...diferenca(V.textos, V.sil)]));

  const z1 = eb;
  const recF = [...F.area, ...furo2d];
  const versoParte = (reg: Path[]) => (ams ? extrudir(diferenca(espelhar(reg), furo2d), 0, dv) : []);
  return {
    base: [...extrudir(diferenca(base2d, verso2d), 0, dv),
      ...(imgRel ? extrudir(base2d, dv, z1)
        : [...extrudir(base2d, dv, zi0), ...extrudir(diferenca(base2d, uniao([...F.sil, ...F.area])), zi0, z1)])],
    imagem: F.sil.length && !F.multi ? extrudir(diferenca(F.sil, recF), zi0, zi1) : [],
    cores: F.multi ? F.cores.map((c) => ({ tri: extrudir(diferenca(c.regiao, recF), zi0, zi1), hex: c.hex })) : [],
    texto_1: extrudir(diferenca(F.linhas[0].reg, furo2d), zi0, zt1),
    texto_2: extrudir(diferenca(F.linhas[1].reg, furo2d), zi0, zt1),
    contorno: extrudir(diferenca(F.contorno, furo2d), zi0, zt1),
    verso_imagem: V.sil.length && !V.multi ? versoParte(diferenca(V.sil, V.area)) : [],
    verso_cores: V.multi ? V.cores.map((c) => ({ tri: versoParte(diferenca(c.regiao, V.area)), hex: c.hex })) : [],
    verso_texto_1: versoParte(V.linhas[0].reg),
    verso_texto_2: versoParte(V.linhas[1].reg),
    verso_contorno: versoParte(V.contorno),
  };
}
