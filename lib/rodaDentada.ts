// Pré-visualização em tempo real das rodas dentadas (parâmetro escondido roda = "dentada") —
// template roda_dentada em prod_designs (scad_template; cópia em scripts/scad/roda_dentada.scad).
// O MESMO algoritmo do .scad: todos os contornos (furo, cubo, raios, dentes) são funções polares
// r(θ) amostradas nos mesmos N ângulos; a hélice roda os dentes por fatias, arredondada a passos
// inteiros da grelha. A malha sai igual à do STL final. Se mudares o .scad, muda aqui.
//
// Coordenadas como no .scad: eixo da roda em z, face de baixo em z = 0, dente 0 centrado em +x.

export const isRodaDentada = (p: Record<string, any> | null | undefined) => !!p && p.roda === 'dentada';

const num = (v: unknown, d: number) => (v !== '' && v !== null && v !== undefined && typeof v !== 'boolean' && Number.isFinite(Number(v)) ? Number(v) : d);
const str = (v: unknown, d: string) => (typeof v === 'string' && v !== '' ? v : d);
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const GR = Math.PI / 180;
// round() do OpenSCAD: as metades arredondam para longe do zero (o Math.round vai para +∞)
const rnd = (x: number) => Math.sign(x) * Math.round(Math.abs(x));

export type ConfigRodas = {
  par: boolean; z1: number; z2: number; m: number; alfa: number; tipo: string; beta: number; h: number;
  bl: number; ff: number; cubo: boolean; cuboD: number; cuboH: number; raios: boolean; nr: number;
  ft1: string; fd1: number; ft2: string; fd2: number;
};

export function configRodas(p: Record<string, any>): ConfigRodas {
  const z1 = Math.round(lim(num(p.dentes, 24), 8, 150));
  const defDe = str(p.definir_por, 'Módulo') === 'Diâmetro exterior';
  const pr = str(p.pressao, '20°');
  return {
    par: str(p.par, 'Só uma roda') === 'Par de rodas',
    z1, z2: Math.round(lim(num(p.dentes2, 12), 8, 150)),
    m: defDe ? lim(num(p.diametro_ext, 40), 8, 300) / (z1 + 2) : lim(num(p.modulo, 1.5), 0.3, 6),
    alfa: pr === '14,5°' ? 14.5 : pr === '25°' ? 25 : 20,
    tipo: str(p.tipo_dente, 'Reto'),
    beta: lim(num(p.angulo_helice, 20), 5, 45),
    h: lim(num(p.espessura, 8), 2, 60),
    bl: lim(num(p.folga_dentes, 0.1), 0, 0.5),
    ff: lim(num(p.folga_furo, 0.2), 0, 0.8),
    cubo: str(p.cubo, 'Sem cubo') === 'Com cubo',
    cuboD: lim(num(p.cubo_d, 16), 6, 120),
    cuboH: lim(num(p.cubo_altura, 6), 1, 40),
    raios: str(p.aligeirar, 'Maciça') === 'Com raios',
    nr: Math.round(lim(num(p.n_raios, 5), 3, 8)),
    ft1: str(p.furo_tipo, 'Redondo'), fd1: lim(num(p.furo_d, 5), 1, 60),
    ft2: str(p.furo_tipo2, 'Redondo'), fd2: lim(num(p.furo_d2, 5), 1, 60),
  };
}

// ── evolvente ──
const inv = (a: number) => Math.tan(a) - a;
const psi = (r: number, rb: number, base: number) => base - inv(Math.acos(Math.min(1, rb / r)));
function bis(d: number, lo: number, hi: number, rb: number, base: number) {
  for (let it = 0; it < 18; it++) {
    const mid = (lo + hi) / 2;
    if (psi(mid, rb, base) > d) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
function raioDente(th: number, z: number, rb: number, ra: number, rf: number, base: number) {
  const t = (th * z) / (2 * Math.PI);
  const dl = (Math.abs(t - Math.round(t)) * 2 * Math.PI) / z;
  const r0 = Math.max(rb, rf), pa = Math.max(0, psi(ra, rb, base)), pr = psi(r0, rb, base);
  return dl <= pa ? ra : dl >= pr ? rf : bis(dl, r0, ra, rb, base);
}

// chaveta (DIN 6885, ranhura no cubo): [largura b, profundidade t2]
const chaveta = (d: number): [number, number] => d < 6 ? [1.5, 0.8] : d <= 8 ? [2, 1.0] : d <= 10 ? [3, 1.4] : d <= 12 ? [4, 1.8] :
  d <= 17 ? [5, 2.3] : d <= 22 ? [6, 2.8] : d <= 30 ? [8, 3.3] : d <= 38 ? [10, 3.3] : [12, 3.3];

function furoDims(tipo: string, d: number, l: number, ff: number): [number, number, number, number] {
  const rc = Math.min((d + ff) / 2, l);
  if (tipo === 'Veio em D') return [rc, rc - Math.max(0.4, 0.1 * d), rc, 0];
  if (tipo === 'Hexagonal') { const af = Math.min((d + ff) / 2, l * Math.cos(30 * GR)); return [af, af, af / Math.cos(30 * GR), 0]; }
  if (tipo === 'Com chaveta') { const xk = Math.min(rc + chaveta(d)[1], l); return [rc, xk, xk, chaveta(d)[0]]; }
  if (tipo === 'Sem furo') return [0, 0, 0, 0];
  return [rc, rc, rc, 0];
}
function raioFuro(th: number, tipo: string, fd: [number, number, number, number]) {
  const c = Math.cos(th), s = Math.sin(th), rc = fd[0];
  if (tipo === 'Veio em D') return c > 1e-6 ? Math.min(rc, fd[1] / c) : rc;
  if (tipo === 'Hexagonal') { const a = (((th / GR) % 60) + 60) % 60 - 30; return fd[1] / Math.cos(a * GR); }
  if (tipo === 'Com chaveta') return c > 1e-6 ? Math.max(rc, Math.min(fd[1] / c, Math.abs(s) < 1e-9 ? 1e9 : fd[3] / 2 / Math.abs(s))) : rc;
  return rc;
}

/** Triângulos (x,y,z seguidos, CCW visto de fora) de uma roda. mao = +1 / -1 (sentido da hélice). */
export function malhaRoda(c: ConfigRodas, z: number, tipoFuro: string, dFuro: number, mao: number): number[] {
  const { m, h } = c;
  const rp = (m * z) / 2, rb = rp * Math.cos(c.alfa * GR), ra = rp + m, rf = rp - 1.25 * m;
  const base = (Math.PI / 2 - c.bl / m) / z + inv(c.alfa * GR);
  const K = Math.max(48, Math.ceil(1440 / z)), N = z * K, DT = (2 * Math.PI) / N;
  const fd = furoDims(tipoFuro, dFuro, rf - 2, c.ff), semFuro = tipoFuro === 'Sem furo';
  const rmaxF = fd[2];
  const rh = c.cubo ? lim(c.cuboD / 2, rmaxF + 1.5, rf - 1) : 0;
  const ri = Math.max(rmaxF + 3, c.cubo ? rh + 1.5 : 0);
  const ro = rf - Math.max(2.5, 2 * m);
  const wr = Math.min(Math.max(3, (ro - ri) * 0.25), (0.6 * 2 * Math.PI * ri) / c.nr);
  const hw = Math.max(1, Math.ceil(wr / 2 / ri / DT));
  const NR = c.nr;
  const temRaios = c.raios && ro - ri >= 5 && Math.floor(N / NR) - 2 * hw >= 2;
  const zt = c.cubo ? h + c.cuboH : h;
  const hel = c.tipo === 'Helicoidal', esp = c.tipo === 'Espinha de peixe';
  const T = hel ? (h * Math.tan(c.beta * GR)) / rp : esp ? ((h / 2) * Math.tan(c.beta * GR)) / rp : 0;
  const S = hel ? lim(Math.ceil(T / GR / 1.0), 2, 60) : esp ? 2 * lim(Math.ceil(T / GR / 1.0), 1, 30) : 1;
  const rot = (f: number) => mao * (hel ? T * f : esp ? T * (1 - Math.abs(2 * f - 1)) : 0);

  const cosA = new Float64Array(N), sinA = new Float64Array(N);
  for (let k = 0; k < N; k++) { cosA[k] = Math.cos(k * DT); sinA[k] = Math.sin(k * DT); }
  const O0 = new Float64Array(N), Bf = new Float64Array(N);
  for (let k = 0; k < N; k++) { O0[k] = raioDente(k * DT, z, rb, ra, rf, base); Bf[k] = raioFuro(k * DT, tipoFuro, fd); }

  // anéis: 0 B0, 1 BT, 2 Hh, 3 HT, 4 Ri0, 5 RiH, 6 Ro0, 7 RoH, 8.. O_s (s = 0..S); depois os 2 centros
  const nAneis = 9 + S;
  const P = new Float64Array((nAneis * N + 2) * 3);
  const anel = (i: number, rr: (k: number) => number, zz: number) => {
    for (let k = 0; k < N; k++) { const r = rr(k), o = (i * N + k) * 3; P[o] = r * cosA[k]; P[o + 1] = r * sinA[k]; P[o + 2] = zz; }
  };
  anel(0, (k) => Bf[k], 0); anel(1, (k) => Bf[k], zt);
  anel(2, () => rh, h); anel(3, () => rh, zt);
  anel(4, () => ri, 0); anel(5, () => ri, h); anel(6, () => ro, 0); anel(7, () => ro, h);
  for (let s = 0; s <= S; s++) {
    const j = rnd(rot(s / S) / DT);
    anel(8 + s, (k) => O0[(((k - j) % N) + N) % N], (h * s) / S);
  }
  const C0 = nAneis, CT = nAneis + 1;
  P[(nAneis * N + 1) * 3 + 2] = zt;
  const cen = (a: number) => (a === C0 ? nAneis * N : nAneis * N + 1);
  const I = (a: number, k: number) => a * N + (((k % N) + N) % N);

  const out: number[] = [];
  const tri = (a: number, b: number, d: number) => { out.push(P[a * 3], P[a * 3 + 1], P[a * 3 + 2], P[b * 3], P[b * 3 + 1], P[b * 3 + 2], P[d * 3], P[d * 3 + 1], P[d * 3 + 2]); };
  const quad = (a: number, b: number, cc: number, d: number) => { tri(a, b, cc); tri(a, cc, d); };
  const todos = Array.from({ length: N }, (_, k) => k);
  const capB = (a: number, b: number, ks: number[]) => { for (const k of ks) a >= C0 ? tri(cen(a), I(b, k + 1), I(b, k)) : quad(I(a, k), I(a, k + 1), I(b, k + 1), I(b, k)); };
  const capT = (a: number, b: number, ks: number[]) => { for (const k of ks) a >= C0 ? tri(cen(a), I(b, k), I(b, k + 1)) : quad(I(a, k), I(b, k), I(b, k + 1), I(a, k + 1)); };
  const pExt = (p: number, q: number, ks: number[]) => { for (const k of ks) quad(I(p, k), I(p, k + 1), I(q, k + 1), I(q, k)); };
  const pInt = (p: number, q: number, ks: number[]) => { for (const k of ks) quad(I(p, k), I(q, k), I(q, k + 1), I(p, k + 1)); };

  const centros = Array.from({ length: NR }, (_, i) => Math.round((i * N) / NR));
  const segRaio: number[] = [], segBuraco: number[] = [];
  for (const cc of centros) for (let k = cc - hw; k < cc + hw; k++) segRaio.push(((k % N) + N) % N);
  for (let i = 0; i < NR; i++) {
    const a = centros[i] + hw, b = (i === NR - 1 ? N : centros[i + 1]) - hw;
    for (let k = a; k < b; k++) segBuraco.push(((k % N) + N) % N);
  }
  const iB0 = semFuro ? C0 : 0, iBT = semFuro ? CT : 1, iTop = c.cubo ? 2 : iBT, iO = 8;

  if (!semFuro) pInt(0, 1, todos);
  if (temRaios) {
    capB(iB0, 4, todos); capB(4, 6, segRaio); capB(6, iO, todos);
    capT(iTop, 5, todos); capT(5, 7, segRaio); capT(7, iO + S, todos);
    pExt(4, 5, segBuraco); pInt(6, 7, segBuraco);
    for (let i = 0; i < NR; i++) {
      const e = centros[i] + hw; quad(I(4, e), I(5, e), I(7, e), I(6, e));
      const f = (i === NR - 1 ? N : centros[i + 1]) - hw; quad(I(4, f), I(6, f), I(7, f), I(5, f));
    }
  } else {
    capB(iB0, iO, todos); capT(iTop, iO + S, todos);
  }
  if (c.cubo) { pExt(2, 3, todos); capT(iBT, 3, todos); }
  for (let s = 0; s < S; s++) pExt(iO + s, iO + s + 1, todos);
  return out;
}

export type MedidasRodas = { m: number; dp1: number; de1: number; dp2: number; de2: number; dist: number; par: boolean };
export function medidasRodas(c: ConfigRodas): MedidasRodas {
  return { m: c.m, dp1: c.m * c.z1, de1: c.m * (c.z1 + 2), dp2: c.m * c.z2, de2: c.m * (c.z2 + 2), dist: (c.m * (c.z1 + c.z2)) / 2, par: c.par };
}

/** Roda 1 e (com par) roda 2, em coordenadas locais; a roda 2 monta-se em x = dist, rodada ROT2 (rad). */
export function construirRodas(p: Record<string, any>) {
  const c = configRodas(p);
  const roda1 = malhaRoda(c, c.z1, c.ft1, c.fd1, 1);
  const roda2 = c.par ? malhaRoda(c, c.z2, c.ft2, c.fd2, -1) : null;
  return { roda1, roda2, cfg: c, medidas: medidasRodas(c), rot2: Math.PI + Math.PI / c.z2 };
}

export const COR_RODA = '#F97316';
