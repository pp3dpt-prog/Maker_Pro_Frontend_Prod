// ── RODA DENTADA (ENGRENAGEM DE EVOLVENTE) ──
// Roda dentada cilíndrica com perfil de evolvente: dentes retos, helicoidais ou em espinha de
// peixe (helicoidal dupla, sem força axial e boa para imprimir). Opcionalmente um par de rodas
// que engrenam (a 2.ª com hélice ao contrário) e a distância entre eixos certa.
//
// A peça inteira é UM polyhedron (sem difference/union): o OpenSCAD do servidor (2021, CGAL)
// exporta-o logo, mesmo com centenas de dentes e hélice. Todos os contornos são funções polares
// r(θ) amostradas nos mesmos N ângulos (furo, cubo, raios, dentes); a hélice é uma rotação dos
// dentes por fatias, arredondada a passos inteiros da grelha (desloca os índices).
// Se mudares as fórmulas, muda também Maker_Pro_Frontend_Prod/lib/rodasDentadas.js (mesmo algoritmo, sem o parâmetro modelo).
//
// Parâmetros:
//   definir_por     "Módulo" | "Diâmetro exterior"
//   modulo          módulo (mm) = diâmetro primitivo / n.º de dentes
//   diametro_ext    diâmetro exterior (mm) da roda 1 → módulo = De / (dentes + 2)
//   dentes          n.º de dentes da roda 1 (8–150)
//   pressao         "20°" | "14,5°" | "25°"   ângulo de pressão
//   tipo_dente      "Reto" | "Helicoidal" | "Espinha de peixe"
//   angulo_helice   (°) só com hélice
//   espessura       largura do dente (mm)
//   folga_dentes    folga entre dentes (mm, tira à espessura do dente no primitivo)
//   furo_tipo       "Redondo" | "Veio em D" | "Hexagonal" | "Com chaveta" | "Sem furo"
//   furo_d          diâmetro do veio (hexagonal: entre faces)
//   folga_furo      folga do furo (mm, soma ao diâmetro)
//   cubo            "Sem cubo" | "Com cubo";  cubo_d, cubo_altura
//   aligeirar       "Maciça" | "Com raios";  n_raios
//   par             "Só uma roda" | "Par de rodas";  dentes2, furo_tipo2, furo_d2
//   peca            "Tudo" | "Roda 1" | "Roda 2" | "Montado"

function _n(v, d) = (is_undef(v) || v == "" || is_string(v) || is_bool(v)) ? d : v;
function _s(v, d) = (is_undef(v) || !is_string(v) || v == "") ? d : v;
function _lim(v, a, b) = max(a, min(b, v));

function PAR()  = _s(par, "Só uma roda") == "Par de rodas";
function Z1()   = round(_lim(_n(dentes, 24), 8, 150));
function Z2()   = round(_lim(_n(dentes2, 12), 8, 150));
function DEF_DE() = _s(definir_por, "Módulo") == "Diâmetro exterior";
function M()    = DEF_DE() ? _lim(_n(diametro_ext, 40), 8, 300) / (Z1() + 2) : _lim(_n(modulo, 1.5), 0.3, 6);
function ALFA() = _s(pressao, "20°") == "14,5°" ? 14.5 : _s(pressao, "20°") == "25°" ? 25 : 20;
function TIPO() = _s(tipo_dente, "Reto");
function BETA() = _lim(_n(angulo_helice, 20), 5, 45);
function H()    = _lim(_n(espessura, 8), 2, 60);
function BL()   = _lim(_n(folga_dentes, 0.1), 0, 0.5);
function FF()   = _lim(_n(folga_furo, 0.2), 0, 0.8);
function CUBO() = _s(cubo, "Sem cubo") == "Com cubo";
function CUBO_D() = _lim(_n(cubo_d, 16), 6, 120);
function CUBO_H() = _lim(_n(cubo_altura, 6), 1, 40);
function RAIOS() = _s(aligeirar, "Maciça") == "Com raios";
function NR()   = round(_lim(_n(n_raios, 5), 3, 8));
function FT1()  = _s(furo_tipo, "Redondo");
function FD1()  = _lim(_n(furo_d, 5), 1, 60);
function FT2()  = _s(furo_tipo2, "Redondo");
function FD2()  = _lim(_n(furo_d2, 5), 1, 60);
function PECA() = _s(peca, "Tudo");

RAD = 180 / PI;   // graus por radiano (o OpenSCAD usa graus na trigonometria)

// ── evolvente ──
function inv(a) = tan(a * RAD) - a;                       // a em radianos
function psi(r, rb, base) = base - inv(acos(rb / r) / RAD);   // meia-espessura angular (rad) no raio r
function bis(d, lo, hi, rb, base, it) = it == 0 ? (lo + hi) / 2 :
  let(mid = (lo + hi) / 2) psi(mid, rb, base) > d ? bis(d, mid, hi, rb, base, it - 1) : bis(d, lo, mid, rb, base, it - 1);

// raio do contorno dos dentes no ângulo th (rad), dente 0 centrado em th = 0
function raio_dente(th, z, rb, ra, rf, base) =
  let(t = th * z / (2 * PI), dl = abs(t - round(t)) * 2 * PI / z,
      r0 = max(rb, rf), pa = max(0, psi(ra, rb, base)), pr = psi(r0, rb, base))
  dl <= pa ? ra : dl >= pr ? rf : bis(dl, r0, ra, rb, base, 18);

// ── chaveta (DIN 6885, ranhura no cubo): [largura b, profundidade t2] ──
function chaveta(d) = d < 6 ? [1.5, 0.8] : d <= 8 ? [2, 1.0] : d <= 10 ? [3, 1.4] : d <= 12 ? [4, 1.8] :
  d <= 17 ? [5, 2.3] : d <= 22 ? [6, 2.8] : d <= 30 ? [8, 3.3] : d <= 38 ? [10, 3.3] : [12, 3.3];

// furo: [rc, extra, rmax, largura da chaveta]; extra = recuo do D / meia-entre-faces do hex / x do fundo da chaveta
function furo_dims(tipo, d, lim) =
  let(rc = min((d + FF()) / 2, lim))
  tipo == "Veio em D"   ? [rc, rc - max(0.4, 0.1 * d), rc, 0] :
  tipo == "Hexagonal"   ? let(af = min((d + FF()) / 2, lim * cos(30))) [af, af, af / cos(30), 0] :
  tipo == "Com chaveta" ? let(xk = min(rc + chaveta(d)[1], lim)) [rc, xk, xk, chaveta(d)[0]] :
  tipo == "Sem furo"    ? [0, 0, 0, 0] : [rc, rc, rc, 0];

function raio_furo(th, tipo, fd) =
  let(c = cos(th * RAD), s = sin(th * RAD), rc = fd[0])
  tipo == "Veio em D"   ? (c > 1e-6 ? min(rc, fd[1] / c) : rc) :
  tipo == "Hexagonal"   ? fd[1] / cos(((th * RAD) % 60 + 60) % 60 - 30) :
  tipo == "Com chaveta" ? (c > 1e-6 ? max(rc, min(fd[1] / c, abs(s) < 1e-9 ? 1e9 : (fd[3] / 2) / abs(s))) : rc) :
  rc;

// ── malha de uma roda: [pontos, faces] com normais para fora (CCW visto de fora) ──
function roda(z, tipoFuro, dFuro, mao) =
  let(
    rp = M() * z / 2, rb = rp * cos(ALFA()), ra = rp + M(), rf = rp - 1.25 * M(),
    base = (PI / 2 - BL() / M()) / z + inv(ALFA() * PI / 180),
    K = max(48, ceil(1440 / z)), N = z * K, DT = 2 * PI / N,
    fd = furo_dims(tipoFuro, dFuro, rf - 2), semFuro = tipoFuro == "Sem furo",
    rmaxF = fd[2],
    rh = CUBO() ? _lim(CUBO_D() / 2, rmaxF + 1.5, rf - 1) : 0,
    ri = max(rmaxF + 3, CUBO() ? rh + 1.5 : 0),
    ro = rf - max(2.5, 2 * M()),
    wr = min(max(3, (ro - ri) * 0.25), 0.6 * 2 * PI * ri / NR()), hw = max(1, ceil((wr / 2) / ri / DT)),
    temRaios = RAIOS() && ro - ri >= 5 && floor(N / NR()) - 2 * hw >= 2,
    zt = CUBO() ? H() + CUBO_H() : H(),
    // hélice: rotação total T (rad) a meio (espinha) ou no topo (helicoidal)
    hel = TIPO() == "Helicoidal", esp = TIPO() == "Espinha de peixe",
    T = hel ? H() * tan(BETA()) / rp : esp ? (H() / 2) * tan(BETA()) / rp : 0,
    S = hel ? _lim(ceil(T * RAD / 1.0), 2, 60) : esp ? 2 * _lim(ceil(T * RAD / 1.0), 1, 30) : 1,
    rot = function(f) mao * (hel ? T * f : esp ? T * (1 - abs(2 * f - 1)) : 0),
    O0 = [for (k = [0:N - 1]) raio_dente(k * DT, z, rb, ra, rf, base)],
    Bf = [for (k = [0:N - 1]) raio_furo(k * DT, tipoFuro, fd)],
    ang = [for (k = [0:N - 1]) k * DT],
    anel = function(rs, zz) [for (k = [0:N - 1]) [rs[k] * cos(ang[k] * RAD), rs[k] * sin(ang[k] * RAD), zz]],
    circ = function(r, zz) [for (k = [0:N - 1]) [r * cos(ang[k] * RAD), r * sin(ang[k] * RAD), zz]],
    // anéis: 0 B0, 1 BT, 2 Hh, 3 HT, 4 Ri0, 5 RiH, 6 Ro0, 7 RoH, 8.. O_s (s = 0..S)
    deslocar = function(s) let(j = round(rot(s / S) / DT)) [for (k = [0:N - 1]) O0[((k - j) % N + N) % N]],
    aneis = concat(
      [anel(Bf, 0), anel(Bf, zt), circ(rh, H()), circ(rh, zt), circ(ri, 0), circ(ri, H()), circ(ro, 0), circ(ro, H())],
      [for (s = [0:S]) anel(deslocar(s), H() * s / S)]),
    pts = concat([for (a = aneis) each a], [[0, 0, 0], [0, 0, zt]]),
    C0 = 8 + S + 1, CT = C0 + 1,   // índices dos anéis "centro" (só sem furo)
    I = function(a, k) a * N + ((k % N) + N) % N,
    cen = function(a) a == C0 ? N * (S + 9) : N * (S + 9) + 1,
    // faixas entre anéis (a interior, b exterior) nos segmentos ks
    capB = function(a, b, ks) [for (k = ks) (a >= C0) ? [cen(a), I(b, k + 1), I(b, k)] : [I(a, k), I(a, k + 1), I(b, k + 1), I(b, k)]],
    capT = function(a, b, ks) [for (k = ks) (a >= C0) ? [cen(a), I(b, k), I(b, k + 1)] : [I(a, k), I(b, k), I(b, k + 1), I(a, k + 1)]],
    pExt = function(p, q, ks) [for (k = ks) [I(p, k), I(p, k + 1), I(q, k + 1), I(q, k)]],
    pInt = function(p, q, ks) [for (k = ks) [I(p, k), I(q, k), I(q, k + 1), I(p, k + 1)]],
    todos = [0:N - 1],
    centros = [for (i = [0:NR() - 1]) round(i * N / NR())],
    segRaio = [for (c = centros) for (k = [c - hw:c + hw - 1]) (k % N + N) % N],
    segBuraco = [for (i = [0:NR() - 1]) let(a = centros[i] + hw, b = (i == NR() - 1 ? N : centros[i + 1]) - hw) for (k = [a:b - 1]) (k % N + N) % N],
    iB0 = semFuro ? C0 : 0, iBT = semFuro ? CT : 1, iTop = CUBO() ? 2 : iBT, iO = 8,
    faces = concat(
      semFuro ? [] : pInt(0, 1, todos),
      temRaios ? concat(capB(iB0, 4, todos), capB(4, 6, segRaio), capB(6, iO, todos),
                        capT(iTop, 5, todos), capT(5, 7, segRaio), capT(7, iO + S, todos),
                        pExt(4, 5, segBuraco), pInt(6, 7, segBuraco),
                        [for (i = [0:NR() - 1]) let(e = centros[i] + hw) [I(4, e), I(5, e), I(7, e), I(6, e)]],
                        [for (i = [0:NR() - 1]) let(e = (i == NR() - 1 ? N : centros[i + 1]) - hw) [I(4, e), I(6, e), I(7, e), I(5, e)]])
               : concat(capB(iB0, iO, todos), capT(iTop, iO + S, todos)),
      CUBO() ? concat(pExt(2, 3, todos), capT(iBT, 3, todos)) : [],
      [for (s = [0:S - 1]) each pExt(iO + s, iO + s + 1, todos)]
    )
  ) [pts, faces];

// ── montagem ──
function mover(m, ang, dx) = [[for (p = m[0]) [p[0] * cos(ang) - p[1] * sin(ang) + dx, p[0] * sin(ang) + p[1] * cos(ang), p[2]]], m[1]];
function juntar(a, b) = let(n = len(a[0])) [concat(a[0], b[0]), concat(a[1], [for (f = b[1]) [for (i = f) i + n]])];
// o polyhedron do OpenSCAD quer as faces no sentido dos ponteiros do relógio vistas de fora
module solido(m) polyhedron(points = m[0], faces = [for (f = m[1]) [for (i = [len(f) - 1:-1:0]) f[i]]], convexity = 10);

function R1() = roda(Z1(), FT1(), FD1(), 1);
function R2() = PAR() ? roda(Z2(), FT2(), FD2(), -1) : undef;
function RA1() = M() * Z1() / 2 + M();
function RA2() = M() * Z2() / 2 + M();
function DIST() = M() * (Z1() + Z2()) / 2;   // distância entre eixos

if (PECA() == "Roda 1" || (PECA() == "Roda 2" && !PAR())) solido(R1());
else if (PECA() == "Roda 2") solido(R2());
else if (PECA() == "Montado" && PAR()) solido(juntar(R1(), mover(R2(), 180 + 180 / Z2(), DIST())));
else if (PAR()) solido(juntar(R1(), mover(R2(), 0, RA1() + RA2() + 4)));
else solido(R1());

echo(str("RODA: modulo=", M(), " Dp1=", M() * Z1(), " De1=", 2 * RA1(), PAR() ? str(" Dp2=", M() * Z2(), " De2=", 2 * RA2(), " distancia_eixos=", DIST()) : ""));
