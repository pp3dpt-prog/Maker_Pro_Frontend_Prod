'use client';

// Cartão "≈ 7 g · 25 min · custo · PVP" no customizador (só makers / admin).
// EstimadorCena vive DENTRO do <Canvas>: lê as malhas da pré-visualização ao vivo (as mesmas peças e
// cores do ficheiro final) e devolve a estimativa; CartaoEstimativa mostra-a com os perfis do maker
// (prod_calc_perfis: 1.ª impressora, 1.º perfil geral e o filamento mais barato) ou valores de omissão.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { supabase } from '@/lib/supabaseClient';
import { ENTRADA_INICIAL, CAMPOS_IMPRESSORA, CAMPOS_GERAL, type EntradaCalc } from '@/lib/calculadoraCustos';
import { estimarPecas, configDeEntrada, custoDaEstimativa, fmtMin, type Estimativa, type PecaMalha } from '@/lib/estimativaImpressao';

const MATERIAIS_SOLIDOS = ['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshPhongMaterial', 'MeshLambertMaterial', 'MeshBasicMaterial'];

function recolher(scene: THREE.Scene): { pecas: PecaMalha[]; assinatura: string } {
  const pecas: PecaMalha[] = [];
  const ids: string[] = [];
  scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  scene.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData?.semEstimativa) return;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial | undefined;
    if (!mat || !MATERIAIS_SOLIDOS.includes(mat.type) || (mat.transparent && mat.opacity < 0.5)) return;
    const pos = m.geometry?.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos || pos.count < 3) return;
    const idx = m.geometry.getIndex();
    const n = idx ? idx.count : pos.count;
    const tri = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
      tri[i * 3] = v.x; tri[i * 3 + 1] = v.y; tri[i * 3 + 2] = v.z;
    }
    const cor = mat.color ? `#${mat.color.getHexString()}` : '#888888';
    pecas.push({ tri, cor });
    ids.push(`${m.geometry.uuid}:${cor}:${m.matrixWorld.elements.map((e) => e.toFixed(2)).join(',')}`);
  });
  return { pecas, assinatura: ids.join('|') };
}

/** Eixo das camadas: a dimensão mais fina se for claramente a espessura (porta-chaves, placas), senão o "para cima" da cena. */
function eixoImpressao(pecas: PecaMalha[]): 0 | 1 | 2 {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of pecas) for (let i = 0; i < p.tri.length; i += 3) for (let k = 0; k < 3; k++) {
    const c = p.tri[i + k]; if (c < min[k]) min[k] = c; if (c > max[k]) max[k] = c;
  }
  const d = [0, 1, 2].map((k) => max[k] - min[k]);
  const ord = [0, 1, 2].sort((a, b) => d[a] - d[b]);
  return d[ord[0]] < d[ord[1]] * 0.5 ? (ord[0] as 0 | 1 | 2) : 1;
}

export type DadosEstimativa = { pecas: PecaMalha[]; eixo: 0 | 1 | 2 } | null;

export function EstimadorCena({ onDados }: { onDados: (d: DadosEstimativa) => void }) {
  const scene = useThree((s) => s.scene);
  const ultima = useRef('');
  useEffect(() => {
    const t = setInterval(() => {
      const { pecas, assinatura } = recolher(scene);
      if (assinatura === ultima.current) return;
      ultima.current = assinatura;
      onDados(pecas.length ? { pecas, eixo: eixoImpressao(pecas) } : null);
    }, 1200);
    return () => clearInterval(t);
  }, [scene, onDados]);
  return null;
}

let perfisCache: Promise<EntradaCalc> | null = null;
function entradaDoMaker(): Promise<EntradaCalc> {
  perfisCache ??= (async () => {
    const e: EntradaCalc = { ...ENTRADA_INICIAL, filamentos: [...ENTRADA_INICIAL.filamentos] };
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return e;
    const { data } = await supabase.from('prod_calc_perfis').select('tipo, nome, material, dados').eq('user_id', user.id).order('nome');
    const ps = (data ?? []) as { tipo: string; material: string | null; dados: Record<string, number> }[];
    const n = e as unknown as Record<string, unknown>;
    const imp = ps.find((p) => p.tipo === 'impressora'), ger = ps.find((p) => p.tipo === 'geral');
    if (imp) for (const k of CAMPOS_IMPRESSORA) if (typeof imp.dados[k] === 'number') n[k] = imp.dados[k];
    if (ger) for (const k of CAMPOS_GERAL) if (typeof ger.dados[k] === 'number') n[k] = ger.dados[k];
    const mats = ps.filter((p) => p.tipo === 'material' && (p.material ?? 'PLA') === 'PLA' && p.dados.precoBobine > 0);
    mats.sort((a, b) => a.dados.precoBobine / (a.dados.pesoBobine || 1000) - b.dados.precoBobine / (b.dados.pesoBobine || 1000));
    if (mats[0]) e.filamentos = [{ ...e.filamentos[0], material: 'PLA', precoBobine: mats[0].dados.precoBobine, pesoBobine: mats[0].dados.pesoBobine || 1000 }];
    e.quantidade = 1;
    return e;
  })().catch(() => { perfisCache = null; return ENTRADA_INICIAL; });
  return perfisCache;
}

const eur = (v: number) => v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });

export function CartaoEstimativa({ dados, nome }: { dados: DadosEstimativa; nome?: string }) {
  const [base, setBase] = useState<EntradaCalc | null>(null);
  const [aberto, setAberto] = useState(false);
  useEffect(() => { entradaDoMaker().then(setBase); }, []);
  const est: Estimativa | null = useMemo(() => (dados && base ? estimarPecas(dados.pecas, configDeEntrada(base), dados.eixo) : null), [dados, base]);
  const r = useMemo(() => (est && base ? custoDaEstimativa(base, est) : null), [est, base]);
  if (!est || !r) return null;
  const link = `/makers/calculadora?${new URLSearchParams({
    nome: nome || 'Modelo pp3d', g: est.porCor.map((c) => c.gramas.toFixed(1)).join(','), min: String(Math.round(est.minutos)), purga: est.purgaG.toFixed(1),
  })}`;
  return (
    <div style={{ position: 'absolute', top: 10, right: 10, maxWidth: 260, background: 'rgba(15,23,42,0.88)', border: '1px solid rgba(148,163,184,0.3)', borderRadius: 10, padding: '8px 12px', color: '#e2e8f0', fontSize: 12, zIndex: 2 }}>
      <button type="button" onClick={() => setAberto((a) => !a)} aria-expanded={aberto}
        style={{ all: 'unset', cursor: 'pointer', display: 'block', fontWeight: 700, lineHeight: 1.5 }}>
        ≈ {est.gramas + est.purgaG < 10 ? (est.gramas + est.purgaG).toFixed(1) : Math.round(est.gramas + est.purgaG)} g · {fmtMin(est.minutos)} · custo {eur(r.custo)}
        <br /><span style={{ color: '#34d399' }}>PVP aconselhado {eur(r.final)}</span> <span style={{ color: '#94a3b8' }}>{aberto ? '▴' : '▾'}</span>
      </button>
      {aberto && (
        <div style={{ marginTop: 6, color: '#cbd5e1', lineHeight: 1.6 }}>
          {est.porCor.map((c) => (
            <div key={c.cor}><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: c.cor, border: '1px solid #475569', marginRight: 6, verticalAlign: 'middle' }} />{c.gramas.toFixed(1)} g</div>
          ))}
          {est.trocas > 0 && <div>{est.trocas} trocas de cor · purga ≈ {est.purgaG.toFixed(1)} g</div>}
          <div>{est.dimensoes.map((d) => d.toFixed(0)).join(' × ')} mm · {est.camadas} camadas</div>
          <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 4 }}>Estimativa sem slicer, com os teus perfis da calculadora (afina a calibração lá).</div>
          <a href={link} style={{ color: '#60a5fa', fontWeight: 700 }}>Abrir na calculadora →</a>
        </div>
      )}
    </div>
  );
}
