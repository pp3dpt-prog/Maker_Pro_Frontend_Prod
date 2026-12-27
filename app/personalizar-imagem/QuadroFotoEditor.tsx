'use client';

// Editor do Quadro com a tua Foto (generation_schema.engine = "quadro-foto").
//
// 1. A foto é reduzida e, por omissão, fica sem fundo — tudo no browser (@imgly/background-removal).
// 2. O backend (/api/vetorizar) transforma-a num retrato a preto com poucos detalhes.
// 3. A moldura, o padrão, o tule e o texto montam-se aqui com lib/quadroFoto.js — o MESMO código
//    que gera o ficheiro do download.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import DownloadStlButton from '@/components/DownloadStlButton';
// @ts-ignore — módulos JS partilhados com o backend (Maker_Pro_Docker_Prod/app)
import { construirQuadro, FORMAS_QUADRO, PADROES } from '@/lib/quadroFoto';
// @ts-ignore
import { fatiasParaTriangulos } from '@/lib/vetorGeom';
// @ts-ignore
import { FONTES_TERMO, fonteTermo, glifoDeTypeface } from '@/lib/termoformagem';

type Ponto = { X: number; Y: number };
type Retrato = { w: number; h: number; mm: number; preto: number; semFundo: boolean; aneis: number[][] };
type Quadro = {
  pecas: { id: string; nome: string; cor: string; fatias: { z0: number; z1: number; regiao: Ponto[][] }[] }[];
  tule: Ponto[][] | null; largura: number; altura: number; alturaTotal: number; zTroca: number; camadaTroca: number; soltos: number; avisos: string[];
};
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

const PADRAO: Record<string, any> = {
  fundo: 'Padrão', padrao: 'Favos', celula: 7, linha: 1, esp_base: 1.2, relevo: 0.8, esp_tule: 2.4,
  forma: 'Retângulo', largura: 180, altura: 150, moldura: 6, furo: 1,
  detalhe: 'Médio', preto: 0, zoom: 100, pos_x: 0, pos_y: 0, espelhar: 0, contorno: 1,
  nome: '', data: '', fonte: 'Lobster', tamanho_nome: 13,
  modo: 'sem_ams', cor_fundo: '#FFFFFF', cor_foto: '#111111', cor_tule: '#FFFFFF',
};
/** Só estes parâmetros mudam o retrato; o resto é montado aqui, sem ir ao servidor. */
const DO_RETRATO = ['fundo', 'forma', 'largura', 'altura', 'moldura', 'tamanho_nome', 'detalhe', 'preto', 'zoom', 'pos_x', 'pos_y', 'espelhar', 'contorno'];

const c = {
  bloco: { padding: 14, background: '#0f172a', border: '1px solid #1e293b', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 10 } as React.CSSProperties,
  titulo: { fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.08em', margin: 0 } as React.CSSProperties,
  label: { display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#cbd5e1', marginBottom: 4 } as React.CSSProperties,
  ajuda: { fontSize: 11, color: '#8a96aa', lineHeight: 1.5, margin: 0 } as React.CSSProperties,
  linha: { display: 'flex', gap: 8, flexWrap: 'wrap' } as React.CSSProperties,
  campo: { width: '100%', padding: '8px 10px', background: '#0b1220', color: '#f1f5f9', border: '1px solid #334155', borderRadius: 8, fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' } as React.CSSProperties,
  seg: (ativo: boolean) => ({
    flex: '1 1 auto', padding: '8px 8px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
    border: `1px solid ${ativo ? '#3b82f6' : '#334155'}`, background: ativo ? 'rgba(59,130,246,0.15)' : 'transparent',
    color: ativo ? '#93c5fd' : '#94a3b8',
  }) as React.CSSProperties,
};

function Slider({ label, valor, min, max, passo, unidade = 'mm', onChange }: {
  label: string; valor: number; min: number; max: number; passo: number; unidade?: string; onChange: (v: number) => void;
}) {
  return (
    <label style={{ display: 'block' }}>
      <span style={c.label}><span>{label}</span><span style={{ color: '#93c5fd', fontWeight: 700 }}>{String(valor).replace('.', ',')}{unidade ? ` ${unidade}` : ''}</span></span>
      <input type="range" min={min} max={max} step={passo} value={valor} onChange={e => onChange(Math.round(Number(e.target.value) * 100) / 100)} style={{ width: '100%', accentColor: '#3b82f6' }} />
    </label>
  );
}

function Botoes({ opcoes, valor, onChange }: { opcoes: { v: any; t: string }[]; valor: any; onChange: (v: any) => void }) {
  return <div style={c.linha}>{opcoes.map(o => <button key={String(o.v)} type="button" aria-pressed={valor === o.v} style={c.seg(valor === o.v)} onClick={() => onChange(o.v)}>{o.t}</button>)}</div>;
}

function Cor({ label, valor, onChange }: { label: string; valor: string; onChange: (v: string) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#cbd5e1', flex: '1 1 120px' }}>
      <input type="color" value={valor} onChange={e => onChange(e.target.value)} style={{ width: 34, height: 28, padding: 0, border: '1px solid #334155', borderRadius: 6, background: 'transparent', cursor: 'pointer' }} />{label}
    </label>
  );
}

/** Reduz a foto (e endireita-a, se o telemóvel a gravou de lado): menos para enviar e para processar. */
async function reduzir(origem: Blob, nome: string, transparente: boolean): Promise<File> {
  const url = URL.createObjectURL(origem);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error('Não consegui abrir a foto. Usa JPG, PNG ou WebP.')); i.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    const tipo = transparente ? 'image/png' : 'image/jpeg';
    const b = await new Promise<Blob | null>(ok => cv.toBlob(ok, tipo, 0.92));
    if (!b) throw new Error('Não consegui preparar a foto.');
    return new File([b], `${nome}.${transparente ? 'png' : 'jpg'}`, { type: tipo });
  } finally { URL.revokeObjectURL(url); }
}

const fontes = new Map<string, Promise<any>>();
function carregarFonte(json: string) {
  if (!fontes.has(json)) {
    fontes.set(json, fetch(`/fonts/${json}.json`).then(r => { if (!r.ok) throw new Error('fonte'); return r.json(); })
      .then(d => glifoDeTypeface(d)).catch(e => { fontes.delete(json); throw e; }));
  }
  return fontes.get(json)!;
}

function Peca({ tris, cor }: { tris: number[]; cor: string }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
    g.computeVertexNormals();
    return g;
  }, [tris]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo}><meshStandardMaterial color={cor} roughness={0.65} metalness={0.02} /></mesh>;
}

/** Tule: plano com uma malha de fios desenhada numa textura. */
function Tule({ regiao, z, cor }: { regiao: Ponto[][]; z: number; cor: string }) {
  const geo = useMemo(() => new THREE.ShapeGeometry(regiao.map(r => new THREE.Shape(r.map(q => new THREE.Vector2(q.X / 1000, q.Y / 1000))))), [regiao]);
  const tex = useMemo(() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const x = cv.getContext('2d')!;
    x.fillStyle = 'rgba(255,255,255,0.10)'; x.fillRect(0, 0, 64, 64);
    x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineWidth = 7;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64); x.stroke();
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 2.2, 1 / 2.2); t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => tex.dispose(), [tex]);
  return <mesh geometry={geo} position={[0, 0, z]}><meshBasicMaterial color={cor} map={tex} transparent side={THREE.DoubleSide} depthWrite={false} /></mesh>;
}

export default function QuadroFotoEditor({ designId, nome, userId, canDownload, bloqueioMsg, downloadsInfo, onUpload, onDownloadSuccess }: Props) {
  const [p, setP] = useState<Record<string, any>>(PADRAO);
  const [original, setOriginal] = useState<File | null>(null);
  const [semFundo, setSemFundo] = useState(true);
  const [caminhos, setCaminhos] = useState<{ com?: string; sem?: string }>({});
  const [retrato, setRetrato] = useState<Retrato | null>(null);
  const [trabalho, setTrabalho] = useState('');
  const [aCalcular, setACalcular] = useState(false);
  const [erro, setErro] = useState('');
  const [nota, setNota] = useState('');
  const [glifo, setGlifo] = useState<{ json: string; g: any } | null>(null);
  const set = (k: string, v: any) => setP(prev => ({ ...prev, [k]: v }));
  // o coração precisa de mais tamanho: a reentrância de cima rouba espaço ao retrato
  const mudarForma = (forma: string) => setP(prev => ({ ...prev, forma, ...(forma === 'Coração' ? { largura: Math.max(prev.largura, 200), altura: Math.max(prev.altura, 190) } : {}) }));
  const imagePath = semFundo ? caminhos.sem : caminhos.com;

  // ── Foto: reduzir, apagar o fundo e enviar ──
  const lote = useRef(0);
  async function preparar(file: File, apagar: boolean) {
    const id = ++lote.current, atual = () => id === lote.current;
    setErro(''); setNota('');
    try {
      setTrabalho('A preparar a foto…');
      const leve = await reduzir(file, 'foto', false);
      let recorte: File | null = null;
      if (apagar) {
        try {
          setTrabalho('A apagar o fundo… (da primeira vez demora mais)');
          const { removeBackground } = await import('@imgly/background-removal');
          const blob = await removeBackground(leve, {
            model: 'isnet_quint8',
            publicPath: `${window.location.origin}/models/bg-removal/`,
            output: { format: 'image/png' },
            progress: (_k: string, feito: number, total: number) => { if (atual()) setTrabalho(`A apagar o fundo… ${Math.round((feito / Math.max(total, 1)) * 100)}%`); },
          });
          recorte = await reduzir(blob, 'foto-sem-fundo', true);
        } catch (e) {
          console.error('Apagar o fundo falhou:', e);
          if (!atual()) return;
          setNota('Não consegui apagar o fundo neste aparelho. A foto fica com o fundo.');
          setSemFundo(false);
        }
      }
      if (!atual()) return;
      setTrabalho('A enviar a foto…');
      const caminho = await onUpload(recorte ?? leve);
      if (atual()) setCaminhos(prev => ({ ...prev, [recorte ? 'sem' : 'com']: caminho }));
    } catch (e: any) {
      if (atual()) setErro(e.message);
    } finally {
      if (atual()) setTrabalho('');
    }
  }
  function escolherFicheiro(file: File | undefined) {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { setErro('Foto demasiado grande (máx. 25 MB).'); return; }
    setOriginal(file); setCaminhos({}); setRetrato(null);
    preparar(file, semFundo);
  }
  function mudarFundoFoto(apagar: boolean) {
    setSemFundo(apagar);
    if (original && !(apagar ? caminhos.sem : caminhos.com)) preparar(original, apagar);
  }

  // ── Retrato no backend ──
  const chave = JSON.stringify([...DO_RETRATO.map(k => p[k]), !!p.nome.trim(), !!p.data.trim()]);
  const pedido = useRef(0);
  useEffect(() => {
    if (!imagePath) return;
    const id = ++pedido.current;
    const t = setTimeout(async () => {
      setACalcular(true); setErro('');
      try {
        const r = await fetch('/api/auth/refresh', { method: 'POST' });
        const { access_token } = r.ok ? await r.json() : {};
        if (!access_token) throw new Error('Inicia sessão para processar a foto.');
        const corpo: Record<string, any> = { engine: 'quadro-foto', image_path: imagePath, nome: p.nome.trim() ? 'x' : '', data: p.data.trim() ? 'x' : '' };
        for (const k of DO_RETRATO) corpo[k] = p[k];
        const res = await fetch('/api/vetorizar', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access_token}` }, body: JSON.stringify(corpo) });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? 'Erro ao processar a foto.');
        if (id === pedido.current) setRetrato(json.vetor);
      } catch (e: any) {
        if (id === pedido.current) setErro(e.message);
      } finally {
        if (id === pedido.current) setACalcular(false);
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imagePath, chave]);

  const comTexto = !!(p.nome.trim() || p.data.trim());
  useEffect(() => {
    if (!comTexto) return;
    let vivo = true;
    const json = (fonteTermo(p.fonte) as { json: string }).json;
    carregarFonte(json).then(g => { if (vivo) setGlifo({ json, g }); }).catch(() => {});
    return () => { vivo = false; };
  }, [p.fonte, comTexto]);

  // ── Geometria no browser ──
  const pd = useDeferredValue(p);
  const resultado = useMemo<{ r: Quadro | null; tris: number[][]; erro: string }>(() => {
    try {
      const r = construirQuadro(retrato, pd, glifo?.g ?? null) as unknown as Quadro;
      return { r, tris: r.pecas.map(q => fatiasParaTriangulos(q.fatias) as number[]), erro: '' };
    } catch (e: any) { return { r: null, tris: [], erro: e.message }; }
  }, [retrato, pd, glifo]);
  const { r, tris } = resultado;
  const tule = p.fundo === 'Tule';
  const ocupado = trabalho || (aCalcular ? 'A fazer o retrato…' : '');
  const paramsDownload = useMemo(() => ({ ...p, image_path: imagePath }), [p, imagePath]);

  return (
    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start', padding: '20px 24px 40px' }}>
      <aside style={{ flex: '1 1 320px', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16, color: '#f1f5f9' }}>{nome}</h3>

        <div style={c.bloco}>
          <p style={c.titulo}>1 · A tua foto</p>
          <label style={{ ...c.seg(false), textAlign: 'center', padding: '14px 10px', borderStyle: 'dashed' }}>
            <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }}
              onChange={e => { escolherFicheiro(e.target.files?.[0]); e.target.value = ''; }} disabled={!userId || !!trabalho} />
            {!userId ? '🔒 Inicia sessão para carregar' : trabalho || (original ? `🖼️ ${original.name} — trocar` : '📁 Escolher foto')}
          </label>
          <Botoes valor={semFundo} onChange={mudarFundoFoto} opcoes={[{ v: true, t: 'Apagar o fundo' }, { v: false, t: 'Manter o fundo' }]} />
          {nota && <p style={{ ...c.ajuda, color: '#fbbf24' }}>{nota}</p>}
          <p style={c.ajuda}>Fica melhor com caras grandes, de frente e bem iluminadas.</p>
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>2 · Fundo do quadro</p>
          <Botoes valor={p.fundo} onChange={v => set('fundo', v)} opcoes={[{ v: 'Padrão', t: 'Com padrão' }, { v: 'Tule', t: 'Com tule' }]} />
          {tule ? (
            <>
              <p style={c.ajuda}>A impressão para a meio: pões o tule por cima e a segunda metade prende-o. As instruções vão com o ficheiro.</p>
              <Slider label="Espessura total" valor={p.esp_tule} min={1.6} max={4} passo={0.4} onChange={v => set('esp_tule', v)} />
            </>
          ) : (
            <>
              <Botoes valor={p.padrao} onChange={v => set('padrao', v)} opcoes={(PADROES as string[]).map(v => ({ v, t: v }))} />
              <Slider label="Tamanho do padrão" valor={p.celula} min={5} max={16} passo={0.5} onChange={v => set('celula', v)} />
              <Slider label="Grossura das linhas" valor={p.linha} min={0.8} max={2.4} passo={0.2} onChange={v => set('linha', v)} />
              <Slider label="Espessura do fundo" valor={p.esp_base} min={0.6} max={3} passo={0.2} onChange={v => set('esp_base', v)} />
              <Slider label="Relevo da foto" valor={p.relevo} min={0.4} max={2} passo={0.2} onChange={v => set('relevo', v)} />
            </>
          )}
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>3 · Retrato</p>
          <span style={{ fontSize: 12, color: '#cbd5e1' }}>Detalhe</span>
          <Botoes valor={p.detalhe} onChange={v => set('detalhe', v)} opcoes={['Pouco', 'Médio', 'Muito'].map(v => ({ v, t: v }))} />
          {tule && p.detalhe === 'Muito' && <p style={{ ...c.ajuda, color: '#fbbf24' }}>Com tule, muito detalhe dá pedaços pequenos que podem descolar da mesa.</p>}
          <Slider label="Quantidade de preto" valor={p.preto} min={-50} max={50} passo={2} unidade="" onChange={v => set('preto', v)} />
          <Slider label="Zoom" valor={p.zoom} min={50} max={300} passo={5} unidade="%" onChange={v => set('zoom', v)} />
          <Slider label="Esquerda / direita" valor={p.pos_x} min={-100} max={100} passo={5} unidade="" onChange={v => set('pos_x', v)} />
          <Slider label="Cima / baixo" valor={p.pos_y} min={-100} max={100} passo={5} unidade="" onChange={v => set('pos_y', v)} />
          <div style={c.linha}>
            {semFundo && <button type="button" aria-pressed={!!p.contorno} style={c.seg(!!p.contorno)} onClick={() => set('contorno', p.contorno ? 0 : 1)}>Contorno à volta</button>}
            <button type="button" aria-pressed={!!p.espelhar} style={c.seg(!!p.espelhar)} onClick={() => set('espelhar', p.espelhar ? 0 : 1)}>Espelhar</button>
          </div>
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>4 · Moldura</p>
          <Botoes valor={p.forma} onChange={mudarForma} opcoes={(FORMAS_QUADRO as string[]).map(v => ({ v, t: v }))} />
          <Slider label="Largura" valor={p.largura} min={100} max={250} passo={5} onChange={v => set('largura', v)} />
          <Slider label="Altura" valor={p.altura} min={100} max={250} passo={5} onChange={v => set('altura', v)} />
          <Slider label="Grossura da moldura" valor={p.moldura} min={3} max={15} passo={0.5} onChange={v => set('moldura', v)} />
          <button type="button" aria-pressed={!!p.furo} style={c.seg(!!p.furo)} onClick={() => set('furo', p.furo ? 0 : 1)}>Furo para pendurar</button>
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>5 · Texto (opcional)</p>
          <input style={c.campo} maxLength={30} placeholder="Nomes, por exemplo Ana & Rui" aria-label="Nomes" value={p.nome} onChange={e => set('nome', e.target.value)} />
          <input style={c.campo} maxLength={30} placeholder="Data ou frase curta" aria-label="Data ou frase curta" value={p.data} onChange={e => set('data', e.target.value)} />
          {comTexto && (
            <>
              <select style={c.campo} aria-label="Tipo de letra" value={p.fonte} onChange={e => set('fonte', e.target.value)}>
                {(FONTES_TERMO as { id: string; nome: string }[]).map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
              {p.forma === 'Coração' && <p style={c.ajuda}>No coração, o texto tira espaço ao retrato. Sem texto, a cara fica maior.</p>}
              <Slider label="Tamanho do nome (encolhe para caber)" valor={p.tamanho_nome} min={7} max={30} passo={1} onChange={v => set('tamanho_nome', v)} />
            </>
          )}
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>6 · Cores e impressora</p>
          <div style={c.linha}>
            <Cor label="Foto e moldura" valor={p.cor_foto} onChange={v => set('cor_foto', v)} />
            {tule ? <Cor label="Tule" valor={p.cor_tule} onChange={v => set('cor_tule', v)} /> : <Cor label="Fundo" valor={p.cor_fundo} onChange={v => set('cor_fundo', v)} />}
          </div>
          {!tule && (
            <>
              <Botoes valor={p.modo} onChange={v => set('modo', v)} opcoes={[{ v: 'sem_ams', t: 'Sem AMS' }, { v: 'ams', t: 'Com AMS' }]} />
              <p style={c.ajuda}>{p.modo === 'ams' ? 'Ficheiro 3MF com o fundo e a foto em partes separadas.' : `Ficheiro STL único. Trocas de filamento uma vez, antes da camada ${r?.camadaTroca ?? '…'}.`}</p>
            </>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {downloadsInfo && (
            <div style={{ ...c.bloco, flexDirection: 'row', justifyContent: 'space-between', padding: '10px 14px' }}>
              <span style={{ fontSize: 12, color: '#8a96aa', fontWeight: 600 }}>Downloads este mês</span>
              <span style={{ fontSize: 14, fontWeight: 800, color: downloadsInfo.usados >= downloadsInfo.limite ? '#f87171' : '#34d399' }}>{downloadsInfo.usados} / {downloadsInfo.limite}</span>
            </div>
          )}
          {bloqueioMsg && <a href="/pricing" style={{ textAlign: 'center', padding: '10px 14px', borderRadius: 10, background: 'rgba(167,139,250,0.1)', border: '1px solid rgba(167,139,250,0.3)', color: '#a78bfa', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>🔒 {bloqueioMsg}</a>}
          {canDownload && r && retrato && imagePath && !ocupado && (
            <DownloadStlButton key={JSON.stringify(paramsDownload)} designId={designId} params={paramsDownload} onSuccess={onDownloadSuccess} label={!tule && p.modo === 'ams' ? 'Download 3MF' : 'Download STL'} />
          )}
        </div>
      </aside>

      <section style={{ flex: '2 1 420px', display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <div style={{ position: 'relative', height: 560, borderRadius: 14, overflow: 'hidden', background: 'radial-gradient(circle at 50% 35%, #b9c3cc, #7d8a96)', border: '1px solid #1e293b' }}>
          {r && (
            <Canvas camera={{ position: [0, -60, 270], fov: 42, near: 1, far: 3000 }} dpr={[1, 2]}>
              <ambientLight intensity={1.1} />
              <directionalLight position={[80, 120, 260]} intensity={1.6} />
              {r.pecas.map((q, i) => <Peca key={q.id} tris={tris[i]} cor={q.id === 'fundo' ? p.cor_fundo : p.cor_foto} />)}
              {r.tule && <Tule regiao={r.tule} z={r.zTroca} cor={p.cor_tule} />}
              <OrbitControls makeDefault enableDamping />
            </Canvas>
          )}
          {(ocupado || erro || resultado.erro || !retrato) && (
            <div role="status" style={{ position: 'absolute', left: 12, right: 12, bottom: 12, textAlign: 'center', fontSize: 13, fontWeight: 600, padding: '10px 12px', borderRadius: 10, background: 'rgba(15,23,42,0.88)', color: !ocupado && (erro || resultado.erro) ? '#fca5a5' : '#e2e8f0' }}>
              {ocupado || erro || resultado.erro || 'Carrega uma foto para veres o teu retrato aqui.'}
            </div>
          )}
          {r && (
            <span style={{ position: 'absolute', top: 10, right: 10, fontSize: 12, fontWeight: 700, color: '#cbd5e1', background: 'rgba(15,23,42,0.8)', padding: '6px 10px', borderRadius: 8 }}>
              {r.largura.toFixed(0)} × {r.altura.toFixed(0)} × {r.alturaTotal.toFixed(1).replace('.', ',')} mm
            </span>
          )}
        </div>
        {r && retrato && (
          <div style={c.bloco}>
            <p style={c.titulo}>Impressão</p>
            <p style={{ ...c.ajuda, color: '#cbd5e1' }}>{tule
              ? `Uma cor. Pausa antes da camada ${r.camadaTroca} para pôr o tule. Pedaços soltos, seguros pelo tule: ${r.soltos}.`
              : `Uma troca de cor, antes da camada ${r.camadaTroca}. O retrato assenta todo no fundo, sem pedaços soltos.`}</p>
            {r.avisos.map((a, i) => <p key={i} style={{ ...c.ajuda, color: '#fbbf24' }}>⚠️ {a}</p>)}
          </div>
        )}
      </section>
    </div>
  );
}
