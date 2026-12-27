'use client';

// Editor do Stencil com a tua Foto (generation_schema.engine = "stencil-foto").
// A foto vira contornos no backend; a placa, as pontes e a simulação da pintura montam-se aqui com
// lib/stencilFoto.js — o MESMO código que gera o ficheiro do download.
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import DownloadStlButton from '@/components/DownloadStlButton';
// @ts-ignore — módulos JS partilhados com o backend (Maker_Pro_Docker_Prod/app)
import { construirStencil, FORMAS_STENCIL, USOS } from '@/lib/stencilFoto';
// @ts-ignore
import { fatiasParaTriangulos } from '@/lib/vetorGeom';
// @ts-ignore
import { FONTES_TERMO, fonteTermo } from '@/lib/termoformagem';
import { Botoes, Cor, Peca, Slider, c, carregarFonte, useFotoCliente, type Ponto } from './FotoComum';

type Stencil = {
  placas: { id: string; nome: string; cor: string; pontes: number; fatias: { z0: number; z1: number; regiao: Ponto[][] }[] }[];
  pinturas: { cor: string; regiao: Ponto[][] }[];
  largura: number; altura: number; espessura: number; pontes: number; avisos: string[];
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
  uso: 'Papel e parede', pintar: 'Sombras', cores: 1, detalhe: 'Médio', preto: 0, zoom: 100, pos_x: 0, pos_y: 0, espelhar: 0, contorno: 0,
  forma: 'Retângulo', largura: 170, altura: 156, margem: 14, espessura: 0.8, ponte: 1.2, pega: 1,
  nome: '', data: '', fonte: 'Lobster', tamanho_nome: 16,
  cor_tinta: '#111111', cor_meio: '#8A8F98', cor_superficie: '#FFFFFF', cor_placa: '#1D4ED8',
};
/** Só estes parâmetros mudam o retrato; o resto é montado aqui, sem ir ao servidor. */
const DO_RETRATO = ['pintar', 'cores', 'forma', 'largura', 'altura', 'margem', 'tamanho_nome', 'detalhe', 'preto', 'zoom', 'pos_x', 'pos_y', 'espelhar', 'contorno'];
/** Cada uso pede uma placa diferente: fina para dobrar no tecido, grossa e simples para polvilhar. */
const POR_USO: Record<string, Record<string, any>> = {
  'Papel e parede': { espessura: 0.8, ponte: 1.2, detalhe: 'Médio' },
  Tecido: { espessura: 0.6, ponte: 1.2, detalhe: 'Médio' },
  'Bolos e café': { espessura: 1.2, ponte: 1.8, detalhe: 'Pouco', cores: 1 },
};
const MESAS = [{ t: 'Mesa 18 cm', v: 170 }, { t: 'Mesa 22 cm', v: 210 }, { t: 'Mesa 25,6 cm', v: 245 }];

export default function StencilFotoEditor({ designId, nome, userId, canDownload, bloqueioMsg, downloadsInfo, onUpload, onDownloadSuccess }: Props) {
  const [p, setP] = useState<Record<string, any>>(PADRAO);
  const [vista, setVista] = useState<'placa' | 'pintura'>('placa');
  const [glifo, setGlifo] = useState<{ json: string; g: any } | null>(null);
  const set = (k: string, v: any) => setP(prev => ({ ...prev, [k]: v }));
  const juntar = (x: Record<string, any>) => setP(prev => ({ ...prev, ...x }));
  // o coração precisa de mais tamanho: a reentrância de cima rouba espaço ao retrato
  const mudarForma = (forma: string) => setP(prev => ({ ...prev, forma, ...(forma === 'Coração' ? { largura: Math.max(prev.largura, 200), altura: Math.max(prev.altura, 190) } : {}) }));
  // tinta clara pede superfície escura, e vice-versa
  const mudarPintar = (pintar: string) => juntar(pintar === 'Sombras' ? { pintar, cor_tinta: '#111111', cor_superficie: '#FFFFFF' } : { pintar, cor_tinta: '#FFFFFF', cor_superficie: '#1F2937' });
  const { original, semFundo, retrato, trabalho, erro, nota, imagePath, ocupado, escolherFicheiro, mudarFundoFoto } = useFotoCliente(onUpload, {
    engine: 'stencil-foto', nome: p.nome.trim() ? 'x' : '', data: p.data.trim() ? 'x' : '', ...Object.fromEntries(DO_RETRATO.map(k => [k, p[k]])),
  });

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
  const { r, placas, tintas, falha } = useMemo<{ r: Stencil | null; placas: number[][]; tintas: number[][]; falha: string }>(() => {
    try {
      const r = construirStencil(retrato, pd, glifo?.g ?? null) as unknown as Stencil;
      return {
        r, falha: '', placas: r.placas.map(q => fatiasParaTriangulos(q.fatias) as number[]),
        tintas: r.pinturas.map((q, i) => (q.regiao.length ? fatiasParaTriangulos([{ z0: 0, z1: 0.3 + i * 0.3, regiao: q.regiao }]) as number[] : [])),
      };
    } catch (e: any) { return { r: null, placas: [], tintas: [], falha: e.message }; }
  }, [retrato, pd, glifo]);
  const duas = p.cores === 2, claras = p.pintar === 'Zonas claras', bolos = p.uso === 'Bolos e café';
  const paramsDownload = useMemo(() => ({ ...p, image_path: imagePath }), [p, imagePath]);
  const desvio = r && r.placas.length === 2 ? r.largura / 2 + 8 : 0;
  const pintura = vista === 'pintura' && !!retrato;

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
          <p style={c.titulo}>2 · O que vais pintar</p>
          <Botoes valor={p.uso} onChange={v => juntar({ uso: v, ...POR_USO[v] })} opcoes={(USOS as string[]).map(v => ({ v, t: v }))} />
          {bolos && <p style={{ ...c.ajuda, color: '#fbbf24' }}>Só para polvilhar, sem encostar à comida: uma peça impressa em 3D não é um utensílio alimentar.</p>}
          <Botoes valor={p.pintar} onChange={mudarPintar} opcoes={[{ v: 'Sombras', t: 'Tinta escura em fundo claro' }, { v: 'Zonas claras', t: 'Tinta clara em fundo escuro' }]} />
          {!bolos && <Botoes valor={p.cores} onChange={v => set('cores', v)} opcoes={[{ v: 1, t: 'Uma cor' }, { v: 2, t: 'Duas cores (2 placas)' }]} />}
          <div style={c.linha}>
            <Cor label={duas ? 'Cor final' : 'Tinta'} valor={p.cor_tinta} onChange={v => set('cor_tinta', v)} />
            {duas && <Cor label="Cor intermédia" valor={p.cor_meio} onChange={v => set('cor_meio', v)} />}
            <Cor label="Superfície" valor={p.cor_superficie} onChange={v => set('cor_superficie', v)} />
          </div>
          <p style={c.ajuda}>As cores servem só para veres como fica a pintura.</p>
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>3 · Retrato</p>
          <span style={{ fontSize: 12, color: '#cbd5e1' }}>Detalhe</span>
          <Botoes valor={p.detalhe} onChange={v => set('detalhe', v)} opcoes={['Pouco', 'Médio', 'Muito'].map(v => ({ v, t: v }))} />
          <Slider label="Quantidade de preto" valor={p.preto} min={-50} max={duas ? 18 : 50} passo={2} unidade="" onChange={v => set('preto', v)} />
          <Slider label="Zoom" valor={p.zoom} min={50} max={300} passo={5} unidade="%" onChange={v => set('zoom', v)} />
          <Slider label="Esquerda / direita" valor={p.pos_x} min={-100} max={100} passo={5} unidade="" onChange={v => set('pos_x', v)} />
          <Slider label="Cima / baixo" valor={p.pos_y} min={-100} max={100} passo={5} unidade="" onChange={v => set('pos_y', v)} />
          <div style={c.linha}>
            {semFundo && <button type="button" aria-pressed={!!p.contorno} style={c.seg(!!p.contorno)} onClick={() => set('contorno', p.contorno ? 0 : 1)}>Contorno à volta</button>}
            <button type="button" aria-pressed={!!p.espelhar} style={c.seg(!!p.espelhar)} onClick={() => set('espelhar', p.espelhar ? 0 : 1)}>Espelhar</button>
          </div>
        </div>

        <div style={c.bloco}>
          <p style={c.titulo}>4 · Placa</p>
          <Botoes valor={p.forma} onChange={mudarForma} opcoes={(FORMAS_STENCIL as string[]).map(v => ({ v, t: v }))} />
          <Botoes valor={p.largura} onChange={v => juntar({ largura: v, altura: v - (p.pega ? 14 : 0) })} opcoes={MESAS} />
          <Slider label="Largura" valor={p.largura} min={80} max={300} passo={1} onChange={v => set('largura', v)} />
          <Slider label="Altura" valor={p.altura} min={80} max={300} passo={1} onChange={v => set('altura', v)} />
          <Slider label="Margem à volta" valor={p.margem} min={10} max={30} passo={1} onChange={v => set('margem', v)} />
          <Slider label="Espessura" valor={p.espessura} min={0.4} max={2} passo={0.2} onChange={v => set('espessura', v)} />
          <Slider label="Largura das pontes" valor={p.ponte} min={0.8} max={3} passo={0.2} onChange={v => set('ponte', v)} />
          <p style={c.ajuda}>As pontes seguram as partes soltas, como o branco dos olhos. Mais largas aguentam melhor, mas notam-se mais na pintura.</p>
          <button type="button" aria-pressed={!!p.pega} style={c.seg(!!p.pega)} onClick={() => set('pega', p.pega ? 0 : 1)}>Pega para levantar (+1,4 cm)</button>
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
              <Slider label="Tamanho do nome (encolhe para caber)" valor={p.tamanho_nome} min={10} max={40} passo={1} onChange={v => set('tamanho_nome', v)} />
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
            <DownloadStlButton key={JSON.stringify(paramsDownload)} designId={designId} params={paramsDownload} onSuccess={onDownloadSuccess} label="Download STL" />
          )}
        </div>
      </aside>

      <section style={{ flex: '2 1 420px', display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <Botoes valor={vista} onChange={setVista} opcoes={[{ v: 'placa', t: duas ? 'Ver as placas' : 'Ver a placa' }, { v: 'pintura', t: 'Ver a pintura' }]} />
        <div style={{ position: 'relative', height: 560, borderRadius: 14, overflow: 'hidden', background: pintura ? p.cor_superficie : 'radial-gradient(circle at 50% 35%, #e7dcc3, #bfae8a)', border: '1px solid #1e293b' }}>
          {r && (
            <Canvas camera={{ position: [0, -30, 300], fov: 42, near: 1, far: 3000 }} dpr={[1, 2]}>
              <ambientLight intensity={pintura ? 3.1 : 1.1} />
              {!pintura && <directionalLight position={[80, 120, 260]} intensity={1.6} />}
              {pintura
                ? r.pinturas.map((q, i) => <Peca key={`t${i}`} tris={tintas[i]} cor={q.cor} />)
                : <group scale={desvio ? 0.55 : 1}>{r.placas.map((q, i) => <group key={q.id} position={[desvio * (i ? 1 : -1), 0, 0]}><Peca tris={placas[i]} cor={p.cor_placa} /></group>)}</group>}
              <OrbitControls makeDefault enableDamping />
            </Canvas>
          )}
          {(ocupado || erro || falha || !retrato) && (
            <div role="status" style={{ position: 'absolute', left: 12, right: 12, bottom: 12, textAlign: 'center', fontSize: 13, fontWeight: 600, padding: '10px 12px', borderRadius: 10, background: 'rgba(15,23,42,0.88)', color: !ocupado && (erro || falha) ? '#fca5a5' : '#e2e8f0' }}>
              {ocupado || erro || falha || 'Carrega uma foto para veres o teu stencil aqui.'}
            </div>
          )}
          {r && (
            <span style={{ position: 'absolute', top: 10, right: 10, fontSize: 12, fontWeight: 700, color: '#cbd5e1', background: 'rgba(15,23,42,0.8)', padding: '6px 10px', borderRadius: 8 }}>
              {r.placas.length === 2 ? '2 × ' : ''}{r.largura.toFixed(0)} × {r.altura.toFixed(0)} × {r.espessura.toFixed(1).replace('.', ',')} mm
            </span>
          )}
        </div>
        {r && retrato && (
          <div style={c.bloco}>
            <p style={c.titulo}>Como se usa</p>
            <p style={{ ...c.ajuda, color: '#cbd5e1' }}>
              {duas ? `Pintas primeiro a cor intermédia e depois a ${claras ? 'clara' : 'escura'}. Os três furos pequenos servem para acertar as duas placas.` : 'A tinta passa pelos buracos. Uma só cor de plástico, sem suportes.'}
              {' '}Pontes: {r.pontes}. As instruções vão com o ficheiro.
            </p>
            {r.avisos.map((a, i) => <p key={i} style={{ ...c.ajuda, color: '#fbbf24' }}>⚠️ {a}</p>)}
          </div>
        )}
      </section>
    </div>
  );
}
