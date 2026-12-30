'use client';

// Editor da Caixa de Sombra (generation_schema.engine = "caixa-sombra").
// A silhueta, a sombra simulada e as peças calculam-se aqui com lib/caixaSombra.js — o MESMO código
// que gera os STL no download. A imagem enviada é a versão reduzida que se vê, em PNG.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import DownloadStlButton from '@/components/DownloadStlButton';
// @ts-ignore — módulo JS partilhado com o backend (Maker_Pro_Docker_Prod/app)
import { construirSombra, leds, lerImagem, light, mascaraFundo, mascaraSombra, medidas, medidasFundo, melhorPosicao, sample, LADO_MAX, PADRAO_SOMBRA } from '@/lib/caixaSombra';
import { Botoes, Cor, Peca, Slider, c } from './FotoComum';

type Medidas = { ax: number; ay: number; h: number; t: number; mm: number; cx: number; cy: number };
type Parte = { name: string; tris: number[]; size: number[]; place: (x: number, y: number, z: number) => number[]; dir?: number[]; up?: number };
type Sombra = { p: Medidas; walls: any[]; parts: Parte[]; avisos: string[]; pontes: number; maior: number };
type Silhueta = { d: Float32Array; w: number; h: number; big: number };
type Leitura = { a: Float32Array; w: number; h: number; limiar: number; inverter: number };
type Props = {
  designId: string;
  nome: string;
  userId: string | null;
  canDownload: boolean;
  bloqueioMsg: string | null;
  downloadsInfo: { usados: number; limite: number } | null;
  onUpload: (file: File) => Promise<string>;
  onDownloadSuccess: () => void;
};

const NOMES: Record<string, string> = { 'parede-cima': 'Parede de cima', 'parede-direita': 'Parede direita', 'parede-baixo': 'Parede de baixo', 'parede-esquerda': 'Parede esquerda', base: 'Base', tubo: 'Tubo da luz', 'tampa-luz': 'Tampa da luz', 'suporte-led': 'Suporte do LED', fundo: 'Painel de fundo', 'tampa-bateria': 'Tampa da bateria', 'fundo-desenho': 'Desenho do fundo' };
const CORES = ['#ffd76a', '#ffc12e', '#ffd76a', '#ffc12e', '#f1f5f9', '#3b82f6', '#64748b', '#94a3b8', '#cbd5e1'];
const N = 640;
const CENTRO = { pos_x: 50, pos_y: 50 };
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const vistaDe = (M: Silhueta, p: Medidas) => ({ x: (M.w / 2 - p.cx) * p.mm, y: (p.cy - M.h / 2) * p.mm, s: Math.max(M.w, M.h) * p.mm * 1.25 });

/** Imagem (PNG, JPG, WebP ou SVG) → canvas reduzido ao tamanho com que o servidor trabalha. */
async function paraCanvas(origem: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(origem);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error('Não consegui abrir a imagem. Usa PNG, JPG, WebP ou SVG.')); i.src = url; });
    const w = img.naturalWidth || 800, h = img.naturalHeight || 800, svg = /svg/.test(origem.type), k = svg ? LADO_MAX / Math.max(w, h) : Math.min(1, LADO_MAX / Math.max(w, h));
    const cv = document.createElement('canvas');
    cv.width = Math.max(8, Math.floor(w * k)); cv.height = Math.max(8, Math.floor(h * k));
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    return cv;
  } finally { URL.revokeObjectURL(url); }
}

type Fundo = { F: Silhueta; m: any; cor: string; desenho: string };
function desenhar(cv: HTMLCanvasElement, M: Silhueta, r: Sombra, fundo: Fundo | null) {
  const g = cv.getContext('2d')!, im = g.createImageData(N, N), p = r.p, L = leds(p), v = vistaDe(M, p);
  const ref = (light as any)([], { ...p, ax: 1e6, ay: 1e6 }, p.ax, 0, L)[1];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const X = v.x + (i / N - 0.5) * v.s, Y = v.y - (j / N - 0.5) * v.s, k = (j * N + i) * 4;
    const [I, I0] = (light as any)(r.walls, p, X, Y, L);
    const f = Math.min(1, Math.pow(I0 / ref, 0.3)), t = I0 ? I / I0 : 0;
    [[45, 105, 130], [34, 85, 125], [20, 40, 105]].forEach(([s, a, b], q) => { im.data[k + q] = s + (a + b * f - s) * t; });
    im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const k = N / v.s, x = (-p.ax - v.x) * k + N / 2, y = (v.y - p.ay) * k + N / 2;
  g.fillStyle = '#ffe9ab'; g.strokeStyle = '#1c1303'; g.lineWidth = 5;
  g.fillRect(x, y, 2 * p.ax * k, 2 * p.ay * k);
  if (fundo) {
    const px = x + (p.ax - fundo.m.X) * k, py = y + (p.ay - fundo.m.Y) * k;
    const x0 = Math.max(0, Math.ceil(px)), y0 = Math.max(0, Math.ceil(py)), w = Math.min(N, Math.floor(px + 2 * fundo.m.X * k)) - x0, h = Math.min(N, Math.floor(py + 2 * fundo.m.Y * k)) - y0;
    if (w > 0 && h > 0) {
      const f = g.createImageData(w, h), a = rgb(fundo.cor), b = rgb(fundo.desenho);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const e = Math.max(0, Math.min(1, ((sample as any)(fundo.F, fundo.m, v.x + ((i + x0) / N - 0.5) * v.s, v.y - ((j + y0) / N - 0.5) * v.s) - 0.5) * 3 + 0.5)), q = (j * w + i) * 4;
        for (let c = 0; c < 3; c++) f.data[q + c] = a[c] + (b[c] - a[c]) * e;
        f.data[q + 3] = 255;
      }
      g.putImageData(f, x0, y0);
    }
  }
  g.strokeRect(x, y, 2 * p.ax * k, 2 * p.ay * k);
  // a tampa preta que esconde o LED
  g.fillStyle = '#14100a'; g.beginPath(); g.arc(N / 2 - v.x * k, N / 2 + v.y * k, 6.65 * k, 0, 7); g.fill();
}

export default function CaixaSombraEditor({ designId, nome, userId, canDownload, bloqueioMsg, downloadsInfo, onUpload, onDownloadSuccess }: Props) {
  const [p, setP] = useState<Record<string, any>>(PADRAO_SOMBRA);
  const [vista, setVista] = useState<'sombra' | 'pecas'>('sombra');
  const [separadas, setSeparadas] = useState(true);
  const [ficheiro, setFicheiro] = useState<File | null>(null);
  const [semFundo, setSemFundo] = useState(false);
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [imagePath, setImagePath] = useState('');
  const [outra, setOutra] = useState<{ nome: string; leitura: Leitura; path: string } | null>(null);
  const [corFundo, setCorFundo] = useState('#d81f26');
  const [corDesenho, setCorDesenho] = useState('#14100a');
  const [trabalho, setTrabalho] = useState('');
  const [erro, setErro] = useState('');
  const set = (k: string, v: any) => setP(prev => ({ ...prev, [k]: v }));

  const lote = useRef(0);
  async function preparar(file: File, apagar: boolean) {
    const id = ++lote.current, atual = () => id === lote.current;
    setErro(''); setImagePath(''); setLeitura(null); setTrabalho('A preparar a imagem…');
    try {
      let origem: Blob = file;
      if (apagar) {
        setTrabalho('A apagar o fundo… (da primeira vez demora mais)');
        try {
          const { removeBackground } = await import('@imgly/background-removal');
          origem = await removeBackground(file, { model: 'isnet_quint8', publicPath: `${window.location.origin}/models/bg-removal/`, output: { format: 'image/png' } });
        } catch (e) { console.error('Apagar o fundo falhou:', e); throw new Error('Não consegui apagar o fundo neste aparelho. Experimenta com o fundo.'); }
      }
      const cv = await paraCanvas(origem);
      if (!atual()) return;
      const l = lerImagem({ data: cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height }) as Leitura;
      // a caixa começa sempre ao meio da figura
      setP(prev => ({ ...prev, ...CENTRO, limiar: l.limiar, inverter: l.inverter }));
      setLeitura(l);
      setTrabalho('A enviar a imagem…');
      const b = await new Promise<Blob | null>(ok => cv.toBlob(ok, 'image/png'));
      if (!b) throw new Error('Não consegui preparar a imagem.');
      const caminho = await onUpload(new File([b], 'silhueta.png', { type: 'image/png' }));
      if (atual()) setImagePath(caminho);
    } catch (e: any) { if (atual()) setErro(e.message); } finally { if (atual()) setTrabalho(''); }
  }
  async function escolherFundo(file: File | undefined) {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { setErro('Imagem demasiado grande (máx. 25 MB).'); return; }
    const id = ++lote.current, atual = () => id === lote.current;
    setErro(''); setTrabalho('A enviar a imagem do fundo…');
    try {
      const cv = await paraCanvas(file);
      const l = lerImagem({ data: cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height }) as Leitura;
      const b = await new Promise<Blob | null>(ok => cv.toBlob(ok, 'image/png'));
      if (!b) throw new Error('Não consegui preparar a imagem.');
      const path = await onUpload(new File([b], 'fundo.png', { type: 'image/png' }));
      if (atual()) setOutra({ nome: file.name, leitura: l, path });
    } catch (e: any) { if (atual()) setErro(e.message); } finally { if (atual()) setTrabalho(''); }
  }
  function escolher(file: File | undefined) {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { setErro('Imagem demasiado grande (máx. 25 MB).'); return; }
    setFicheiro(file); preparar(file, semFundo);
  }
  function mudarFundo(v: boolean) { if (v === semFundo) return; setSemFundo(v); if (ficheiro) preparar(ficheiro, v); }

  // ── Geometria no browser ──
  const pd = useDeferredValue(p);
  const M = useMemo<Silhueta | null>(() => (leitura ? mascaraSombra(leitura, { limiar: pd.limiar, inverter: pd.inverter, suavizar: pd.suavizar }) as Silhueta | null : null), [leitura, pd.limiar, pd.inverter, pd.suavizar]);
  const F = useMemo<Silhueta | null>(() => (M ? mascaraFundo(M, outra?.leitura ?? null, { fundo: pd.fundo, fundo_inverter: pd.fundo_inverter }) as Silhueta | null : null), [M, outra, pd.fundo, pd.fundo_inverter]);
  const { r, falha } = useMemo<{ r: Sombra | null; falha: string }>(() => {
    if (!M) return { r: null, falha: leitura ? 'Não encontrei nenhuma silhueta. Ajusta o limiar ou inverte claro e escuro.' : '' };
    try { return { r: construirSombra(M, pd, F as any) as unknown as Sombra, falha: '' }; } catch (e: any) { return { r: null, falha: e.message }; }
  }, [M, F, pd, leitura]);
  const montadas = useMemo(() => (r && vista === 'pecas' ? r.parts.map(q => {
    const d = separadas ? 45 : 0, o: number[] = new Array(q.tris.length);
    for (let i = 0; i < o.length; i += 3) {
      const v = q.place(q.tris[i], q.tris[i + 1], q.tris[i + 2]);
      o[i] = v[0] + (q.dir ? q.dir[0] * d : 0); o[i + 1] = v[1] + (q.dir ? q.dir[1] * d : 0); o[i + 2] = v[2] - r.p.h / 2 + (q.up ?? 0) * d;
    }
    // as paredes de cima e da esquerda ficam espelhadas ao montar: vira os triângulos para a luz bater certo
    const a = q.place(0, 0, 0), e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(([x, y, z]) => q.place(x, y, z).map((n, i) => n - a[i]));
    const det = e[0][0] * (e[1][1] * e[2][2] - e[1][2] * e[2][1]) - e[0][1] * (e[1][0] * e[2][2] - e[1][2] * e[2][0]) + e[0][2] * (e[1][0] * e[2][1] - e[1][1] * e[2][0]);
    if (det < 0) for (let i = 0; i < o.length; i += 9) for (let k = 0; k < 3; k++) [o[i + 3 + k], o[i + 6 + k]] = [o[i + 6 + k], o[i + 3 + k]];
    return o;
  }) : []), [r, vista, separadas]);

  const tela = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (tela.current && M && r && vista === 'sombra') desenhar(tela.current, M, r, F && { F, m: medidasFundo(F, r.p, pd), cor: corFundo, desenho: corDesenho }); }, [M, F, r, vista, pd, corFundo, corDesenho]);
  const arrasto = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  function arrastar(e: React.PointerEvent<HTMLCanvasElement>) {
    const a = arrasto.current; if (!a || !M) return;
    const m = medidas(M, p) as Medidas, k = vistaDe(M, m).s / m.mm / e.currentTarget.clientWidth, lim = (v: number) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;
    setP(prev => ({ ...prev, pos_x: lim(a.px + (e.clientX - a.x) * k / M.w * 100), pos_y: lim(a.py + (e.clientY - a.y) * k / M.h * 100) }));
  }

  const paramsDownload = useMemo(() => ({ ...p, image_path: imagePath, ...(p.fundo === 'Outra' && outra ? { fundo_path: outra.path } : {}) }), [p, imagePath, outra]);
  const faltaFundo = p.fundo !== 'Nenhum' && !F;
  const pilhas = p.alimentacao === 'Pilhas', bateria = p.alimentacao === 'Bateria', estado = trabalho || erro || falha;

  return (
    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start', padding: '20px 24px 40px' }}>
      <aside style={{ flex: '1 1 320px', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16, color: '#f1f5f9' }}>{nome}</h3>

        <div style={c.bloco}>
          <p style={c.titulo}>1 · A tua imagem</p>
          <label style={{ ...c.seg(false), textAlign: 'center', padding: '14px 10px', borderStyle: 'dashed' }}>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" style={{ display: 'none' }}
              onChange={e => { escolher(e.target.files?.[0]); e.target.value = ''; }} disabled={!userId || !!trabalho} />
            {!userId ? '🔒 Inicia sessão para carregar' : trabalho || (ficheiro ? `🖼️ ${ficheiro.name} — trocar` : '📁 Escolher imagem')}
          </label>
          <Botoes valor={semFundo} onChange={mudarFundo} opcoes={[{ v: false, t: 'Desenho ou logótipo' }, { v: true, t: 'Foto: apagar o fundo' }]} />
          <p style={c.ajuda}>Resulta melhor com silhuetas de corpo cheio, de uma só cor.</p>
          <Slider label="Limiar da silhueta" valor={p.limiar} min={2} max={98} passo={1} unidade="%" onChange={v => set('limiar', v)} />
          <Slider label="Suavizar o contorno" valor={p.suavizar} min={0} max={8} passo={1} unidade="" onChange={v => set('suavizar', v)} />
          <button type="button" aria-pressed={!!p.inverter} style={c.seg(!!p.inverter)} onClick={() => set('inverter', p.inverter ? 0 : 1)}>Inverter claro e escuro</button>
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>2 · Tamanho</p>
          <Slider label="Sombra (maior lado)" valor={p.tamanho} min={200} max={900} passo={10} onChange={v => set('tamanho', v)} />
          <Slider label="Largura da caixa" valor={p.largura} min={80} max={220} passo={2} onChange={v => set('largura', v)} />
          <Slider label="Altura da caixa" valor={p.altura} min={80} max={220} passo={2} onChange={v => set('altura', v)} />
          <Slider label="Distância da luz à parede" valor={p.luz} min={70} max={160} passo={2} onChange={v => set('luz', v)} />
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>3 · Posição da caixa</p>
          <button type="button" style={c.seg(p.pos_x === 50 && p.pos_y === 50)} disabled={!M} onClick={() => setP(prev => ({ ...prev, ...CENTRO }))}>Pôr a caixa ao meio</button>
          <button type="button" style={c.seg(false)} disabled={!M} onClick={() => M && setP(prev => ({ ...prev, ...melhorPosicao(M, prev) }))}>Procurar a posição com menos pontes</button>
          <Slider label="Esquerda / direita" valor={p.pos_x} min={0} max={100} passo={0.5} unidade="%" onChange={v => set('pos_x', v)} />
          <Slider label="Cima / baixo" valor={p.pos_y} min={0} max={100} passo={0.5} unidade="%" onChange={v => set('pos_y', v)} />
          <p style={c.ajuda}>Também podes arrastar a caixa na pré-visualização.</p>
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>4 · Imagem no fundo da caixa</p>
          <Botoes valor={p.fundo} onChange={v => set('fundo', v)} opcoes={[{ v: 'Nenhum', t: 'Sem imagem' }, { v: 'Mesma', t: 'A da sombra' }, { v: 'Outra', t: 'Outra imagem' }]} />
          {p.fundo === 'Outra' && (
            <label style={{ ...c.seg(false), textAlign: 'center', padding: '14px 10px', borderStyle: 'dashed' }}>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" style={{ display: 'none' }}
                onChange={e => { escolherFundo(e.target.files?.[0]); e.target.value = ''; }} disabled={!userId || !!trabalho} />
              {!userId ? '🔒 Inicia sessão para carregar' : outra ? `🖼️ ${outra.nome} — trocar` : '📁 Escolher a imagem do fundo'}
            </label>
          )}
          {p.fundo !== 'Nenhum' && (<>
            <Slider label="Tamanho do desenho" valor={p.fundo_tamanho} min={30} max={150} passo={1} unidade="%" onChange={v => set('fundo_tamanho', v)} />
            <Slider label="Mais abaixo / mais acima" valor={p.fundo_y} min={-60} max={60} passo={1} unidade="%" onChange={v => set('fundo_y', v)} />
            {p.fundo === 'Outra' && <button type="button" aria-pressed={!!p.fundo_inverter} style={c.seg(!!p.fundo_inverter)} onClick={() => set('fundo_inverter', p.fundo_inverter ? 0 : 1)}>Inverter claro e escuro</button>}
            <div style={c.linha}><Cor label="Cor do fundo" valor={corFundo} onChange={setCorFundo} /><Cor label="Cor do desenho" valor={corDesenho} onChange={setCorDesenho} /></div>
            <p style={c.ajuda}>Painel fino que assenta dentro da caixa, com a imagem em duas cores. As cores são só para veres aqui: na impressão contam os filamentos que usares.</p>
          </>)}
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>5 · Peças e luz</p>
          <Slider label="Espessura das paredes" valor={p.espessura} min={1.2} max={3} passo={0.2} onChange={v => set('espessura', v)} />
          <Slider label="Largura das pontes" valor={p.ponte} min={1} max={4} passo={0.2} onChange={v => set('ponte', v)} />
          <Botoes valor={p.alimentacao} onChange={v => set('alimentacao', v)} opcoes={[{ v: 'USB', t: 'Cabo USB' }, { v: 'Bateria', t: 'Bateria' }, { v: 'Pilhas', t: '3 pilhas AA' }]} />
          <p style={c.ajuda}>Um só LED branco de 5 mm "chapéu de palha", de 0,5 W, com uma resistência de {bateria ? 10 : pilhas ? 15 : 18} Ω. Fica no topo do tubo, tapado por cima, e a luz sai a toda a volta por um anel de acrílico transparente de 10 mm. {bateria ? 'Bateria LiPo 103450 com proteção, carregador TP4056 USB-C e interruptor de 10 × 15 mm, escondidos na base. A ficha e o interruptor ficam por baixo da caixa. Precisa de pelo menos 120 × 110 mm.' : pilhas ? 'Nunca uses 4 pilhas alcalinas: queimam o LED.' : 'Gasta cerca de 0,1 A.'}</p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {downloadsInfo && (
            <div style={{ ...c.bloco, flexDirection: 'row', justifyContent: 'space-between', padding: '10px 14px' }}>
              <span style={{ fontSize: 12, color: '#8a96aa', fontWeight: 600 }}>Downloads este mês</span>
              <span style={{ fontSize: 14, fontWeight: 800, color: downloadsInfo.usados >= downloadsInfo.limite ? '#f87171' : '#34d399' }}>{downloadsInfo.usados} / {downloadsInfo.limite}</span>
            </div>
          )}
          {bloqueioMsg && <a href="/pricing" style={{ textAlign: 'center', padding: '10px 14px', borderRadius: 10, background: 'rgba(167,139,250,0.1)', border: '1px solid rgba(167,139,250,0.3)', color: '#a78bfa', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>🔒 {bloqueioMsg}</a>}
          {canDownload && r && imagePath && !trabalho && !faltaFundo && (
            <DownloadStlButton key={JSON.stringify(paramsDownload)} designId={designId} params={paramsDownload} onSuccess={onDownloadSuccess} label={`Download STL (${r.parts.length} ficheiros)`} />
          )}
        </div>
      </aside>

      <section style={{ flex: '2 1 420px', display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <Botoes valor={vista} onChange={setVista} opcoes={[{ v: 'sombra', t: 'Ver a sombra' }, { v: 'pecas', t: 'Ver as peças' }]} />
        <div style={{ position: 'relative', minHeight: 340, borderRadius: 14, overflow: 'hidden', background: '#17110a', border: '1px solid #1e293b' }}>
          {r && vista === 'sombra' && (
            <canvas ref={tela} width={N} height={N} role="img" aria-label="Simulação da sombra projetada na parede" style={{ display: 'block', width: '100%', maxWidth: 640, margin: '0 auto', aspectRatio: '1', cursor: 'grab', touchAction: 'pan-y' }}
              onPointerDown={e => { arrasto.current = { x: e.clientX, y: e.clientY, px: p.pos_x, py: p.pos_y }; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={arrastar} onPointerUp={() => { arrasto.current = null; }} onPointerCancel={() => { arrasto.current = null; }} />
          )}
          {r && vista === 'pecas' && (
            <div style={{ height: 560 }}>
              <Canvas camera={{ position: [230, 140, 400], fov: 40, near: 1, far: 4000 }} dpr={[1, 2]}>
                <ambientLight intensity={1.3} />
                <directionalLight position={[150, 250, 350]} intensity={1.8} />
                <directionalLight position={[-200, -150, 100]} intensity={0.7} />
                {montadas.map((t, i) => <Peca key={r.parts[i].name} tris={t} cor={r.parts[i].name === 'fundo' ? corFundo : r.parts[i].name === 'fundo-desenho' ? corDesenho : CORES[i]} />)}
                <OrbitControls makeDefault enableDamping />
              </Canvas>
            </div>
          )}
          {(estado || !r) && (
            <div role="status" style={{ position: 'absolute', left: 12, right: 12, bottom: 12, textAlign: 'center', fontSize: 13, fontWeight: 600, padding: '10px 12px', borderRadius: 10, background: 'rgba(15,23,42,0.88)', color: !trabalho && (erro || falha) ? '#fca5a5' : '#e2e8f0' }}>
              {estado || 'Carrega uma imagem para veres a sombra aqui.'}
            </div>
          )}
        </div>
        {vista === 'pecas' && r && <Botoes valor={separadas} onChange={setSeparadas} opcoes={[{ v: true, t: 'Separadas' }, { v: false, t: 'Montadas' }]} />}
        {r && (
          <div style={c.bloco}>
            <p style={c.titulo}>Peças</p>
            {r.parts.map(q => <span key={q.name} style={{ ...c.label, marginBottom: 0 }}><span>{NOMES[q.name]}</span><span>{q.size.map(v => v.toFixed(1).replace('.', ',')).join(' × ')} mm</span></span>)}
            <p style={{ ...c.ajuda, color: '#cbd5e1' }}>
              {r.pontes ? `${r.pontes} ${r.pontes > 1 ? 'zonas soltas presas' : 'zona solta presa'} por pontes finas, que podem deixar um risco ténue. ` : 'Tudo ligado, sem pontes. '}
              Paredes em preto opaco, sem suportes. As instruções de montagem e ligação vão com os ficheiros.
            </p>
            {r.avisos.map((a, i) => <p key={i} style={{ ...c.ajuda, color: '#fbbf24' }}>⚠️ {a}</p>)}
          </div>
        )}
      </section>
    </div>
  );
}
