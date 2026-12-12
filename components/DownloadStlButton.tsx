'use client';

import { useEffect, useState } from 'react';

// Marca "Made by PP3D" nas costas (só o admin, nos designs com marca_pp3d.ativo — ver
// /admin/produtos). Vai como params.marca_pp3d / cor_marca; o backend (lib/marca.js) embute-a
// na face de baixo, numa parte própria do 3MF.
const CORES_MARCA: [string, string][] = [
  ['#159AE3', 'Azul PP3D'], ['#111111', 'Preto'], ['#F5F5F5', 'Branco'], ['#9CA3AF', 'Cinzento'],
  ['#E0A526', 'Dourado'], ['#DC2626', 'Vermelho'], ['#16A34A', 'Verde'], ['#F472B6', 'Rosa'],
];

type Props = {
  designId: string;
  params: Record<string, any>;
  onSuccess?: () => void;
  /** Texto do botão (por omissão "Download STL"). */
  label?: string;
};

export default function DownloadStlButton({ designId, params, onSuccess, label = 'Download STL' }: Props) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marcaDisp, setMarcaDisp] = useState(false);
  const [comMarca, setComMarca] = useState(false);
  const [corMarca, setCorMarca] = useState('#159AE3');
  // posição da marca, vista de trás: −100 esquerda/baixo … 0 meio … 100 direita/cima
  const [posX, setPosX] = useState(0);
  const [posY, setPosY] = useState(0);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/marca-pp3d?design_id=${encodeURIComponent(designId)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (vivo) setMarcaDisp(!!j?.disponivel); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [designId]);

  async function handleDownload() {
    setError(null);
    setLoading(true);
    try {
      const refreshResp = await fetch('/api/auth/refresh', { method: 'POST' });
      if (!refreshResp.ok) throw new Error('É necessário estar autenticado.');
      const { access_token } = await refreshResp.json();
      if (!access_token) throw new Error('É necessário estar autenticado.');

      const res = await fetch('/api/download-stl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access_token}` },
        body: JSON.stringify({ design_id: designId, params: marcaDisp && comMarca ? { ...params, marca_pp3d: 1, cor_marca: corMarca, marca_pos_x: posX, marca_pos_y: posY } : params }),
      });

      if (res.status === 402) {
        const text = await res.text();
        if (text === 'DOWNLOAD_LIMIT_REACHED') throw new Error('Limite de downloads mensais atingido. Faz upgrade do teu plano.');
        throw new Error('Não tens acesso a este download.');
      }
      if (res.status === 403) {
        const text = await res.text();
        if (text === 'COMMERCIAL_LICENSE_REQUIRED') throw new Error('Este modelo é exclusivo para makers com licença comercial (plano Fundador Pro ou Commercial).');
        throw new Error(text || 'Não tens acesso a este download.');
      }
      if (!res.ok) throw new Error(await res.text() || 'Erro ao gerar o download.');

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition');
      let filename = blob.type.includes('zip') ? `${designId}.zip` : `${designId}.stl`;
      if (disposition) {
        const match = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
        if (match?.[1]) filename = match[1].replace(/['"]/g, '');
      }

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setDone(true);
      onSuccess?.();
    } catch (err: any) {
      setError(err.message || 'Erro inesperado.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {marcaDisp && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', borderRadius: 8, border: '1px dashed #059669', background: 'rgba(5,150,105,0.08)' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#a7f3d0', fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" checked={comMarca} onChange={e => { setComMarca(e.target.checked); setDone(false); }} />
            Marca &quot;Made by PP3D&quot; nas costas <span style={{ fontWeight: 400, color: '#6ee7b7' }}>(só admin)</span>
          </label>
          {comMarca && (
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: '#94a3b8', marginRight: 4 }}>Cor:</span>
              {CORES_MARCA.map(([hex, nome]) => (
                <button key={hex} type="button" title={nome} onClick={() => { setCorMarca(hex); setDone(false); }} style={{
                  width: 18, height: 18, borderRadius: 5, background: hex, cursor: 'pointer', padding: 0,
                  border: corMarca === hex ? '2px solid #34d399' : '1px solid #334155',
                }} />
              ))}
            </div>
          )}
          {comMarca && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>Posição (vista de trás){posX === 0 && posY === 0 ? ' — ao meio' : ''}:</span>
              {([['← Esquerda', 'Direita →', posX, setPosX], ['↓ Baixo', 'Cima ↑', posY, setPosY]] as const).map(([a, b, v, setV]) => (
                <div key={a} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, color: '#94a3b8' }}>
                  <span style={{ width: 54 }}>{a}</span>
                  <input type="range" min={-100} max={100} step={10} value={v}
                    onChange={e => { setV(Number(e.target.value)); setDone(false); }}
                    style={{ flex: 1, accentColor: '#34d399' }} />
                  <span style={{ width: 50, textAlign: 'right' }}>{b}</span>
                </div>
              ))}
              {(posX !== 0 || posY !== 0) && (
                <button type="button" onClick={() => { setPosX(0); setPosY(0); setDone(false); }}
                  style={{ alignSelf: 'flex-start', fontSize: 10, color: '#94a3b8', background: 'transparent', border: '1px solid #334155', borderRadius: 6, padding: '2px 8px', cursor: 'pointer' }}>
                  ↺ Ao meio
                </button>
              )}
              <span style={{ fontSize: 10, color: '#64748b' }}>Vai o mais perto possível deste lado, sempre numa zona plana com espaço.</span>
            </div>
          )}
        </div>
      )}
      <button
        onClick={handleDownload}
        disabled={loading || done}
        style={{
          padding: '12px 16px', borderRadius: 10,
          border: done ? '1px solid #34d399' : '1px solid #334155',
          background: done ? 'rgba(52,211,153,0.1)' : '#0f172a',
          color: done ? '#34d399' : '#e2e8f0',
          fontWeight: 700, fontSize: 14,
          cursor: (loading || done) ? 'not-allowed' : 'pointer',
          opacity: loading ? 0.7 : 1,
          transition: 'all 0.2s',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          width: '100%', fontFamily: 'inherit',
        }}
      >
        {loading ? (<><Spinner />A preparar download…</>) : done ? '✅ Download concluído!' : (<><DownloadIcon />{label}</>)}
      </button>
      {error && <p style={{ margin: 0, color: '#f87171', fontSize: 12, textAlign: 'center' }}>{error}</p>}
      {done && (
        <a
          href="https://ko-fi.com/pp3dpt"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            padding: '8px 14px', borderRadius: 8, textDecoration: 'none',
            background: 'rgba(255,94,91,0.1)', border: '1px solid rgba(255,94,91,0.25)',
            color: '#ff7875', fontSize: 12, fontWeight: 600,
          }}
        >
          ☕ Gostaste? Apoia o projeto no Ko-fi
        </a>
      )}
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
      <path d="M7.5 1v9M4 7l3.5 3.5L11 7M2 13h11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function Spinner() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none" style={{ animation: 'spin 0.8s linear infinite' }}>
      <circle cx="7.5" cy="7.5" r="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="20" strokeDashoffset="10" strokeLinecap="round"/>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </svg>
  );
}
