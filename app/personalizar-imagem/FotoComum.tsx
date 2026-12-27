'use client';

// Peças comuns aos editores que partem de uma fotografia do cliente (Quadro e Stencil):
// controlos, preparação da foto no browser e pedido do retrato ao backend.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
// @ts-ignore — módulo JS partilhado com o backend
import { glifoDeTypeface } from '@/lib/termoformagem';

export type Ponto = { X: number; Y: number };
export type Retrato = { w: number; h: number; mm: number; preto: number; semFundo: boolean; aneis: number[][]; meio?: number[][] };

export const c = {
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

export function Slider({ label, valor, min, max, passo, unidade = 'mm', onChange }: {
  label: string; valor: number; min: number; max: number; passo: number; unidade?: string; onChange: (v: number) => void;
}) {
  return (
    <label style={{ display: 'block' }}>
      <span style={c.label}><span>{label}</span><span style={{ color: '#93c5fd', fontWeight: 700 }}>{String(valor).replace('.', ',')}{unidade ? ` ${unidade}` : ''}</span></span>
      <input type="range" min={min} max={max} step={passo} value={valor} onChange={e => onChange(Math.round(Number(e.target.value) * 100) / 100)} style={{ width: '100%', accentColor: '#3b82f6' }} />
    </label>
  );
}

export function Botoes({ opcoes, valor, onChange }: { opcoes: { v: any; t: string }[]; valor: any; onChange: (v: any) => void }) {
  return <div style={c.linha}>{opcoes.map(o => <button key={String(o.v)} type="button" aria-pressed={valor === o.v} style={c.seg(valor === o.v)} onClick={() => onChange(o.v)}>{o.t}</button>)}</div>;
}

export function Cor({ label, valor, onChange }: { label: string; valor: string; onChange: (v: string) => void }) {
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
export function carregarFonte(json: string) {
  if (!fontes.has(json)) {
    fontes.set(json, fetch(`/fonts/${json}.json`).then(r => { if (!r.ok) throw new Error('fonte'); return r.json(); })
      .then(d => glifoDeTypeface(d)).catch(e => { fontes.delete(json); throw e; }));
  }
  return fontes.get(json)!;
}

export function Peca({ tris, cor }: { tris: number[]; cor: string }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
    g.computeVertexNormals();
    return g;
  }, [tris]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo}><meshStandardMaterial color={cor} roughness={0.65} metalness={0.02} /></mesh>;
}

/** Foto do cliente: reduz, apaga o fundo (opcional), envia e pede o retrato sempre que `corpo` muda. */
export function useFotoCliente(onUpload: (file: File) => Promise<string>, corpo: Record<string, any>) {
  const [original, setOriginal] = useState<File | null>(null);
  const [semFundo, setSemFundo] = useState(true);
  const [caminhos, setCaminhos] = useState<{ com?: string; sem?: string }>({});
  const [retrato, setRetrato] = useState<Retrato | null>(null);
  const [trabalho, setTrabalho] = useState('');
  const [aCalcular, setACalcular] = useState(false);
  const [erro, setErro] = useState('');
  const [nota, setNota] = useState('');
  const imagePath = semFundo ? caminhos.sem : caminhos.com;
  const chave = JSON.stringify(corpo);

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
        const res = await fetch('/api/vetorizar', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access_token}` }, body: JSON.stringify({ ...JSON.parse(chave), image_path: imagePath }) });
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

  return { original, semFundo, retrato, trabalho, erro, nota, imagePath, ocupado: trabalho || (aCalcular ? 'A fazer o retrato…' : ''), escolherFicheiro, mudarFundoFoto };
}
