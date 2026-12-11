// ── MARCADORES DE COPO — NOME NA BORDA ──
// Peça plana numa só impressão: o nome assente numa barra que acaba num "U" (gancho).
// A barra do nome fica por fora do copo, o "U" passa por cima da borda e a perna curta fica
// por dentro, a apertar o vidro (a folga vai fechando do "U" para a ponta, que abre um pouco
// para entrar bem). O nome fica espetado para fora do copo, como uma barbatana.
// Opcional: um símbolo pequenino (coração, estrela, cartola, carro, …) na barra, por fora do
// copo, encostado à dobra do "U".
// Até 12 nomes de uma vez, já arrumados na mesa.
//
// Parâmetros:
//   quantidade         1–12
//   nome_1 … nome_12   nomes; esc_nome_<i> (0–1) é calculado pelo servidor (lib/textFit.js,
//                      generation_schema.ajuste_texto) para o nome caber na largura
//   fonte, tamanho_nome (mm), largura (zona do nome, mm)
//   simbolo            "Nenhum" | "Coração" | "Estrela" | … (tabela SIMBOLOS)
//   tamanho_simbolo    % da altura das maiúsculas (50–120)
//   enterrar_simbolo   mm que o símbolo entra a mais na barra (0–1.6; a parte de baixo é cortada)
//   rodar_simbolo      graus (−30 a 30), à volta do ponto de apoio na barra
//   espessura          espessura da peça (mm)
//   espessura_vidro    espessura do vidro na borda do copo (mm)
//   modo               "corpo" (barra e gancho) | "nome" | "simbolo" | "uma_peca" | "tudo"
// A pré-visualização (frontend lib/marcadoresCopoExtra.ts, borda()) usa as mesmas fórmulas.

function _q()     = is_undef(quantidade) ? 6 : max(1, min(12, round(quantidade)));
function _fonte() = is_undef(fonte) ? "Luckiest Guy" : fonte;
function _tam()   = is_undef(tamanho_nome) ? 8 : max(5, min(16, tamanho_nome));
function _larg()  = is_undef(largura) ? 45 : max(25, min(80, largura));
function _esp()   = is_undef(espessura) ? 3 : max(2, min(5, espessura));
function _vidro() = is_undef(espessura_vidro) ? 2.5 : max(1, min(6, espessura_vidro));
function _modo()  = is_undef(modo) ? "tudo" : modo;
function _simb()  = is_undef(simbolo) ? "Nenhum" : simbolo;
function _fsim()  = is_undef(tamanho_simbolo) ? 0.7 : max(0.5, min(1.2, tamanho_simbolo / 100));
function _entS()  = is_undef(enterrar_simbolo) ? 0 : max(0, min(1.6, enterrar_simbolo));
function _rotS()  = is_undef(rodar_simbolo) ? 0 : max(-30, min(30, rodar_simbolo));

function _nome(i) =
    i == 0 ? (is_undef(nome_1)  ? "" : nome_1)  : i == 1 ? (is_undef(nome_2)  ? "" : nome_2)  :
    i == 2 ? (is_undef(nome_3)  ? "" : nome_3)  : i == 3 ? (is_undef(nome_4)  ? "" : nome_4)  :
    i == 4 ? (is_undef(nome_5)  ? "" : nome_5)  : i == 5 ? (is_undef(nome_6)  ? "" : nome_6)  :
    i == 6 ? (is_undef(nome_7)  ? "" : nome_7)  : i == 7 ? (is_undef(nome_8)  ? "" : nome_8)  :
    i == 8 ? (is_undef(nome_9)  ? "" : nome_9)  : i == 9 ? (is_undef(nome_10) ? "" : nome_10) :
    i == 10 ? (is_undef(nome_11) ? "" : nome_11) : (is_undef(nome_12) ? "" : nome_12);
function _esc(i) =
    i == 0 ? (is_undef(esc_nome_1)  ? 1 : esc_nome_1)  : i == 1 ? (is_undef(esc_nome_2)  ? 1 : esc_nome_2)  :
    i == 2 ? (is_undef(esc_nome_3)  ? 1 : esc_nome_3)  : i == 3 ? (is_undef(esc_nome_4)  ? 1 : esc_nome_4)  :
    i == 4 ? (is_undef(esc_nome_5)  ? 1 : esc_nome_5)  : i == 5 ? (is_undef(esc_nome_6)  ? 1 : esc_nome_6)  :
    i == 6 ? (is_undef(esc_nome_7)  ? 1 : esc_nome_7)  : i == 7 ? (is_undef(esc_nome_8)  ? 1 : esc_nome_8)  :
    i == 8 ? (is_undef(esc_nome_9)  ? 1 : esc_nome_9)  : i == 9 ? (is_undef(esc_nome_10) ? 1 : esc_nome_10) :
    i == 10 ? (is_undef(esc_nome_11) ? 1 : esc_nome_11) : (is_undef(esc_nome_12) ? 1 : esc_nome_12);

W        = 2.0;    // largura da barra e do gancho (mm)
SOBRE    = 0.4;    // quanto as letras entram na barra (para ficarem agarradas)
PERNA    = 22;     // comprimento da perna de dentro (mm)
PONTA    = 3;      // aba da ponta, aberta para fora (mm)
ANG_PONTA = 25;     // abertura da ponta do gancho (fechada um pouco, para apertar melhor no copo)

// folgas (entre as faces de dentro): no "U" um pouco mais do que o vidro (a borda é
// arredondada), na ponta um pouco menos (para apertar)
function _gU()    = _vidro() + 1.2;
function _gP()    = max(0.6, _vidro() - 0.6);
function _rc()    = (_gU() + W) / 2;                  // raio da linha central do "U"

// Medidas das fontes do servidor (fração do size do OpenSCAD), feitas com o opentype.js:
//   [fonte, limiar, esticão, base]
//   limiar  = topo da maiúscula mais alta + 0.01 — o que fica acima disto são acentos
//   esticão = maior distância acento→letra + 0.06: os acentos (Ã, É, Ê, Ó…) ficariam soltos e
//             sairiam como bocadinhos separados, por isso a parte acima do limiar é "esticada" para
//             baixo até entrar um pouco na letra (o topo das letras fica abaixo do limiar e os
//             buracos do O/A/B não enchem)
//   base    = quanto a letra mais "levantada" fica acima da linha de base (Luckiest Guy salta)
// Para acrescentar uma fonte: medir com scripts/medir_fontes_borda.mjs e juntar aqui e no select.
FONTES = [
    ["Luckiest Guy", 1.015, 0.162, 0.066],
    ["Anton", 1.214, 0.135, 0.001],
    ["Sigmar One", 0.984, 0.153, 0.006],
    ["Oswald", 1.15, 0.185, 0],
    ["Racing Sans One", 0.906, 0.164, 0],
    ["Baloo 2", 0.875, 0.15, 0],
    ["Chewy", 1.072, 0.156, 0],
    ["Pacifico", 1.228, 0.156, 0],
    ["Lobster", 1.061, 0.156, 0],
    ["Aladin", 1.025, 0.122, 0],
    ["Amarante", 1.095, 0.179, 0],
    ["Press Start 2P", 1.399, 0, 0.174],
    ["Open Sans", 1.017, 0.161, 0.001]];
function _fm() = let(m = [for (a = FONTES) if (a[0] == _fonte()) a]) len(m) ? m[0] : ["", 1.02, 0.19, 0.07];

// ---------- símbolos ----------
// [nome, base plana?, largura, anéis] — anéis: o contorno e depois os buracos (janelas do carro);
// altura 1, base em y = 0, centrados em x.
// Os de base plana assentam na barra como as letras; os outros (ponta ou curva em baixo)
// entram pela barra abaixo, para ficarem bem agarrados.
SIMBOLOS = [
    ["Coração", false, 1.107, [[[0,0.761],[0.014,0.817],[0.031,0.855],[0.058,0.895],[0.095,0.934],[0.141,0.966],[0.196,0.989],[0.256,1],[0.318,0.996],[0.38,0.978],[0.436,0.946],[0.485,0.903],[0.522,0.85],[0.545,0.79],[0.553,0.726],[0.545,0.662],[0.522,0.597],[0.485,0.535],[0.38,0.417],[0.196,0.256],[0.095,0.159],[0.031,0.077],[0.014,0.045],[0,0],[-0.014,0.045],[-0.031,0.077],[-0.095,0.159],[-0.196,0.256],[-0.38,0.417],[-0.485,0.535],[-0.522,0.597],[-0.545,0.662],[-0.553,0.726],[-0.545,0.79],[-0.522,0.85],[-0.485,0.903],[-0.436,0.946],[-0.38,0.978],[-0.318,0.996],[-0.256,1],[-0.196,0.989],[-0.141,0.966],[-0.095,0.934],[-0.058,0.895],[-0.031,0.855],[-0.014,0.817]]]],
    ["Estrela", false, 1.051, [[[0,1],[-0.146,0.648],[-0.526,0.618],[-0.237,0.37],[-0.325,0],[-0,0.198],[0.325,0],[0.237,0.37],[0.526,0.618],[0.146,0.648]]]],
    ["Flor", false, 1.038, [[[0,1],[-0.042,0.985],[-0.077,0.943],[-0.102,0.88],[-0.115,0.807],[-0.11,0.633],[-0.116,0.613],[-0.136,0.614],[-0.3,0.672],[-0.374,0.683],[-0.441,0.679],[-0.492,0.658],[-0.519,0.623],[-0.518,0.578],[-0.489,0.532],[-0.437,0.488],[-0.371,0.454],[-0.204,0.405],[-0.187,0.393],[-0.194,0.374],[-0.3,0.236],[-0.333,0.17],[-0.35,0.104],[-0.346,0.049],[-0.321,0.012],[-0.278,0],[-0.225,0.013],[-0.168,0.049],[-0.115,0.101],[-0.016,0.245],[-0,0.258],[0.016,0.245],[0.115,0.101],[0.168,0.049],[0.225,0.013],[0.278,0],[0.321,0.012],[0.346,0.049],[0.35,0.104],[0.333,0.17],[0.3,0.236],[0.194,0.374],[0.187,0.393],[0.204,0.405],[0.371,0.454],[0.437,0.488],[0.489,0.532],[0.518,0.578],[0.519,0.623],[0.492,0.658],[0.441,0.679],[0.374,0.683],[0.3,0.672],[0.136,0.614],[0.116,0.613],[0.11,0.633],[0.115,0.807],[0.102,0.88],[0.077,0.943],[0.042,0.985]]]],
    ["Floco de neve", false, 0.875, [[[-0.096,0.109],[-0.113,0.109],[-0.128,0.118],[-0.137,0.145],[-0.128,0.164],[-0.037,0.254],[-0.037,0.415],[-0.055,0.426],[-0.194,0.345],[-0.229,0.217],[-0.246,0.2],[-0.275,0.202],[-0.29,0.221],[-0.274,0.299],[-0.391,0.233],[-0.415,0.234],[-0.433,0.25],[-0.438,0.273],[-0.427,0.295],[-0.311,0.363],[-0.387,0.388],[-0.396,0.411],[-0.383,0.437],[-0.359,0.443],[-0.231,0.409],[-0.092,0.49],[-0.092,0.51],[-0.231,0.591],[-0.355,0.558],[-0.38,0.561],[-0.396,0.585],[-0.387,0.612],[-0.311,0.637],[-0.423,0.702],[-0.435,0.717],[-0.438,0.736],[-0.423,0.761],[-0.391,0.767],[-0.274,0.701],[-0.29,0.779],[-0.275,0.798],[-0.246,0.8],[-0.229,0.783],[-0.194,0.655],[-0.055,0.574],[-0.037,0.585],[-0.037,0.746],[-0.13,0.84],[-0.137,0.864],[-0.121,0.887],[-0.096,0.891],[-0.037,0.837],[-0.036,0.973],[-0.023,0.992],[0.005,1],[0.026,0.989],[0.037,0.968],[0.037,0.837],[0.096,0.891],[0.121,0.887],[0.137,0.864],[0.13,0.84],[0.037,0.746],[0.037,0.585],[0.055,0.574],[0.194,0.655],[0.229,0.783],[0.246,0.8],[0.275,0.798],[0.29,0.779],[0.274,0.701],[0.391,0.767],[0.415,0.766],[0.433,0.75],[0.438,0.727],[0.427,0.705],[0.311,0.637],[0.387,0.612],[0.396,0.585],[0.383,0.563],[0.359,0.557],[0.231,0.591],[0.092,0.51],[0.092,0.49],[0.231,0.409],[0.355,0.442],[0.38,0.439],[0.396,0.415],[0.387,0.388],[0.311,0.363],[0.423,0.298],[0.435,0.283],[0.438,0.264],[0.419,0.236],[0.391,0.233],[0.274,0.299],[0.29,0.221],[0.275,0.202],[0.246,0.2],[0.229,0.217],[0.194,0.345],[0.055,0.426],[0.037,0.415],[0.037,0.254],[0.13,0.16],[0.137,0.145],[0.135,0.128],[0.117,0.111],[0.092,0.111],[0.037,0.163],[0.037,0.032],[0.026,0.011],[0.005,0],[-0.023,0.008],[-0.036,0.027],[-0.037,0.163]]]],
    ["Cartola", true, 1.818, [[[-0.855,0],[-0.889,0.012],[-0.903,0.029],[-0.909,0.049],[-0.908,0.138],[-0.897,0.162],[-0.88,0.175],[-0.855,0.182],[-0.549,0.182],[-0.618,1],[0.618,1],[0.549,0.182],[0.855,0.182],[0.88,0.175],[0.903,0.153],[0.909,0.127],[0.908,0.044],[0.9,0.024],[0.885,0.009],[0.855,0]]]],
    ["Gorro de Pai Natal", true, 1.762, [[[-0.766,0.001],[-0.825,0.021],[-0.852,0.046],[-0.871,0.078],[-0.88,0.115],[-0.881,0.159],[-0.866,0.219],[-0.835,0.257],[-0.803,0.276],[-0.766,0.285],[-0.713,0.286],[-0.659,0.556],[-0.484,0.833],[-0.266,0.915],[-0.241,0.961],[-0.208,0.983],[-0.169,0.992],[0.268,1],[0.306,0.993],[0.711,0.714],[0.762,0.705],[0.803,0.685],[0.845,0.646],[0.872,0.596],[0.881,0.551],[0.878,0.506],[0.863,0.462],[0.83,0.416],[0.784,0.383],[0.74,0.368],[0.695,0.365],[0.65,0.374],[0.6,0.401],[0.555,0.452],[0.533,0.517],[0.537,0.584],[0.245,0.788],[0.389,0.635],[0.529,0.286],[0.592,0.285],[0.628,0.276],[0.669,0.249],[0.691,0.219],[0.706,0.171],[0.701,0.09],[0.678,0.046],[0.628,0.01],[0.579,0]]]],
    ["Papillon (laço)", false, 2.02, [[[-0.137,0.255],[-0.177,0.266],[-0.97,0.002],[-0.998,0.005],[-1.01,0.031],[-1.01,0.969],[-1.002,0.991],[-0.988,0.999],[-0.97,0.998],[-0.177,0.734],[-0.137,0.745],[0.137,0.745],[0.177,0.734],[0.97,0.998],[0.988,0.999],[1.005,0.987],[1.01,0.969],[1.01,0.031],[0.998,0.005],[0.97,0.002],[0.177,0.266],[0.137,0.255]]]],
    ["Garrafa", true, 0.654, [[[-0.24,0],[-0.268,0.007],[-0.299,0.028],[-0.316,0.051],[-0.326,0.087],[-0.327,0.538],[-0.32,0.575],[-0.305,0.599],[-0.284,0.618],[-0.238,0.634],[-0.125,0.769],[-0.115,0.769],[-0.115,0.865],[-0.134,0.872],[-0.144,0.891],[-0.144,0.974],[-0.136,0.992],[-0.115,1],[0.126,0.998],[0.144,0.977],[0.144,0.894],[0.136,0.874],[0.115,0.865],[0.115,0.769],[0.125,0.769],[0.238,0.634],[0.268,0.627],[0.299,0.606],[0.316,0.584],[0.325,0.557],[0.327,0.096],[0.32,0.059],[0.305,0.035],[0.284,0.016],[0.24,0]]]],
    ["Carro", true, 2.38, [[[-0.457,0.229],[-0.465,0.169],[-0.488,0.114],[-0.514,0.078],[-0.559,0.039],[-0.598,0.017],[-0.656,0.002],[-0.716,0.002],[-0.773,0.017],[-0.825,0.047],[-0.876,0.102],[-0.902,0.155],[-0.914,0.229],[-1.098,0.231],[-1.13,0.242],[-1.165,0.27],[-1.182,0.299],[-1.19,0.332],[-1.19,0.495],[-1.182,0.539],[-1.149,0.584],[-1.12,0.601],[-1.087,0.609],[-0.686,0.61],[-0.5,0.974],[-0.474,0.997],[0.362,1],[0.381,0.996],[0.402,0.978],[0.633,0.61],[1.098,0.607],[1.13,0.596],[1.157,0.576],[1.177,0.549],[1.188,0.518],[1.19,0.332],[1.182,0.299],[1.165,0.27],[1.13,0.242],[1.098,0.231],[0.914,0.229],[0.902,0.155],[0.884,0.114],[0.858,0.078],[0.8,0.031],[0.73,0.004],[0.686,0],[0.627,0.008],[0.585,0.024],[0.535,0.057],[0.504,0.089],[0.481,0.127],[0.462,0.184],[0.457,0.229]],[[-0.057,0.876],[-0.4,0.876],[-0.524,0.648],[-0.057,0.648]],[[0.305,0.876],[0.057,0.876],[0.057,0.648],[0.476,0.648]]]],
    ["Jipe", true, 2.587, [[[-0.255,0.25],[-0.264,0.192],[-0.29,0.13],[-0.331,0.076],[-0.37,0.044],[-0.415,0.02],[-0.481,0.002],[-0.548,0.002],[-0.598,0.014],[-0.672,0.054],[-0.72,0.102],[-0.76,0.176],[-0.774,0.25],[-0.968,0.251],[-0.998,0.267],[-1.014,0.3],[-1.068,0.289],[-1.123,0.293],[-1.163,0.305],[-1.211,0.332],[-1.25,0.371],[-1.282,0.432],[-1.293,0.5],[-1.282,0.568],[-1.258,0.618],[-1.221,0.659],[-1.163,0.695],[-1.109,0.71],[-1.068,0.711],[-1.014,0.7],[-0.976,0.683],[-0.937,0.654],[-0.582,0.654],[-0.582,1],[0.736,1],[0.571,0.654],[1.241,0.654],[1.276,0.637],[1.292,0.607],[1.293,0.308],[1.284,0.276],[1.263,0.257],[1.241,0.25],[1.091,0.25],[1.078,0.176],[1.038,0.102],[0.976,0.044],[0.899,0.009],[0.832,0],[0.781,0.005],[0.732,0.02],[0.674,0.054],[0.637,0.088],[0.599,0.145],[0.581,0.192],[0.572,0.25]],[[-0.457,0.904],[-0.457,0.692],[0.043,0.692],[0.043,0.904]],[[0.649,0.904],[0.139,0.904],[0.139,0.692],[0.572,0.692]]]],
    ["Lua", false, 0.931, [[[0.466,0.247],[0.399,0.158],[0.326,0.094],[0.241,0.045],[0.148,0.013],[0.051,0],[-0.047,0.007],[-0.142,0.032],[-0.23,0.075],[-0.307,0.135],[-0.372,0.209],[-0.421,0.294],[-0.453,0.386],[-0.465,0.484],[-0.459,0.581],[-0.434,0.676],[-0.39,0.764],[-0.352,0.817],[-0.295,0.876],[-0.243,0.916],[-0.187,0.948],[-0.126,0.973],[-0.063,0.99],[0.002,0.999],[0.072,0.999],[-0.003,0.955],[-0.066,0.901],[-0.117,0.834],[-0.153,0.76],[-0.175,0.679],[-0.18,0.596],[-0.17,0.513],[-0.137,0.422],[-0.093,0.351],[-0.025,0.281],[0.044,0.235],[0.121,0.203],[0.203,0.187],[0.286,0.187],[0.381,0.208]]]],
    ["Círculo", false, 1, [[[0.5,0.5],[0.49,0.402],[0.462,0.309],[0.416,0.222],[0.354,0.146],[0.278,0.084],[0.191,0.038],[0.098,0.01],[0,0],[-0.098,0.01],[-0.191,0.038],[-0.278,0.084],[-0.354,0.146],[-0.416,0.222],[-0.462,0.309],[-0.49,0.402],[-0.5,0.5],[-0.49,0.598],[-0.462,0.691],[-0.416,0.778],[-0.354,0.854],[-0.278,0.916],[-0.191,0.962],[-0.098,0.99],[0,1],[0.098,0.99],[0.191,0.962],[0.278,0.916],[0.354,0.854],[0.416,0.778],[0.462,0.691],[0.49,0.598]]]],
    ["Quadrado", true, 1, [[[0.5,0],[0.5,1],[-0.5,1],[-0.5,0]]]],
    ["Triângulo", true, 1.155, [[[-0.577,0],[0.577,0],[0,1]]]],
    ["Losango", false, 0.75, [[[0,0],[0.375,0.5],[0,1],[-0.375,0.5]]]],
    ["Hexágono", true, 1.155, [[[0.577,0.5],[0.289,1],[-0.289,1],[-0.577,0.5],[-0.289,0],[0.289,0]]]]];
function _sdat() = let(m = [for (a = SIMBOLOS) if (a[0] == _simb()) a]) len(m) ? m[0] : undef;
function _temS()  = !is_undef(_sdat());
AFUNDA = 0.6;        // quanto os símbolos sem base plana (ponta ou curva em baixo) entram a mais na barra
// base do símbolo (no máximo até 0.4 mm do fundo da barra)
function _yS()    = max(-W/2 + 0.4, W/2 - SOBRE - (_sdat()[1] ? 0 : AFUNDA) - _entS());
function _hS()    = (W/2 - SOBRE + (_fm()[1] - 0.01 - _fm()[3]) * _tam() * _fsim()) - _yS();  // altura total
function _wS()    = _sdat()[2] * _hS();
// rodado: cada lado pode ir até meia largura·cos + altura·|sen| do ponto de apoio
function _meiaS() = _wS()/2 * cos(_rotS()) + _hS() * abs(sin(_rotS()));
FOLGA_DOBRA = 0.8;   // do símbolo ao início do "U"
// a zona do nome acaba 4 mm antes da dobra; com símbolo, antes do símbolo (1.5 mm de folga)
function _R()     = _temS() ? max(0, FOLGA_DOBRA + 2*_meiaS() + 1.5 - 4) : 0;

function _xi()    = -4 - _larg() - _R() - 2;          // início da barra

module osso(a, b, r) { hull() { translate(a) circle(r); translate(b) circle(r); } }

module gancho2d() {
    rc = _rc();
    osso([_xi(), 0], [0, 0], W/2);                                    // barra do nome
    translate([0, -rc]) intersection() {                              // "U"
        difference() { circle(rc + W/2); circle(rc - W/2); }
        translate([0, -rc - W]) square([rc + W, 2*rc + 2*W]);
    }
    a = [0, -2*rc]; b = [-PERNA, -(_gP() + W)];                       // perna de dentro
    osso(a, b, W/2);
    osso(b, b + [-PONTA*cos(ANG_PONTA), -PONTA*sin(ANG_PONTA)], W/2);              // ponta aberta
}

module texto2d(i) {
    text(_nome(i), size=_tam()*_esc(i), font=_fonte(), halign="center", valign="baseline");
}

module nome2d(i) {
    s = _tam()*_esc(i); a = _fm();
    if (_nome(i) != "")
        translate([_xi() + 2 + _larg()/2, W/2 - SOBRE - a[3]*s]) intersection() {
          // nada passa para baixo da barra (é o lado do vidro): corta a cedilha do Ç e as pernas do g/p/j
          translate([-500, -W + SOBRE + a[3]*s]) square([1000, 100]);
          offset(delta=0.01) union() {
            texto2d(i);
            minkowski() {
                intersection() { texto2d(i); translate([-500, a[1]*s]) square([1000, 2*s]); }
                translate([-0.01, -a[2]*s]) square([0.02, a[2]*s]);
            }
          }
        }
}

// símbolo: igual em todos os marcadores, encostado à dobra; nada passa para baixo da barra
module simb2d() {
    d = _sdat(); an = d[3];
    if (_temS()) intersection() {
        translate([_xi(), -W/2]) square([-_xi(), 100]);
        translate([-FOLGA_DOBRA - _meiaS(), _yS()]) rotate(_rotS()) scale(_hS()) difference() {
            polygon(an[0]);
            for (k = [for (j = [0:len(an)-1]) if (j > 0) j]) polygon(an[k]);
        }
    }
}

// tudo em 2D e uma só extrusão por modo: a união dos marcadores faz-se em 2D (rápida) em vez de
// juntar sólidos 3D com o CGAL (muito lento no servidor)
module corpo2d()    { gancho2d(); }
module nomeS2d(i)   { difference() { nome2d(i); gancho2d(); } }
module simboloS2d() { difference() { simb2d(); gancho2d(); } }
module junto2d(i)   { union() { gancho2d(); nome2d(i); simb2d(); } }   // uma só peça

// ---------- arrumação na mesa (em coluna, como na foto; duas colunas a partir de 7) ----------
function _porcol() = _q() > 6 ? ceil(_q() / 2) : _q();
function _passoY() = _tam()*1.55 + 2*_rc() + W + 2;   // 1.55: acentos altos (Anton, Press Start)
function _passoX() = _larg() + _R() + 6 + 2*_rc() + W + 8;
function pos(i) = [floor(i / _porcol()) * _passoX(), -(i % _porcol()) * _passoY()];

linear_extrude(_esp()) {
    if (_modo() == "corpo")
        for (i=[0:_q()-1]) translate(pos(i)) corpo2d();
    if (_modo() == "nome")
        for (i=[0:_q()-1]) translate(pos(i)) nomeS2d(i);
    if (_modo() == "simbolo")
        for (i=[0:_q()-1]) translate(pos(i)) simboloS2d();
    if (_modo() == "uma_peca" || _modo() == "tudo")
        for (i=[0:_q()-1]) translate(pos(i)) junto2d(i);
}
