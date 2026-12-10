'use client';

// Escolha dos perfis de marca onde uma publicação sai (PP3D, PPtronica…).
import { PERFIS_MARCA, type PerfilMarca } from '@/lib/perfis-marca';

const COR: Record<PerfilMarca, string> = { pp3d: '#3b82f6', pptronica: '#f59e0b' };

export const TODOS_PERFIS: PerfilMarca[] = PERFIS_MARCA.map(p => p.id);

export default function SeletorPerfis({ valor, onChange }: { valor: PerfilMarca[]; onChange: (v: PerfilMarca[]) => void }) {
  function alternar(id: PerfilMarca) {
    const novo = valor.includes(id) ? valor.filter(v => v !== id) : [...valor, id];
    if (novo.length) onChange(TODOS_PERFIS.filter(p => novo.includes(p))); // nunca fica vazio
  }
  return (
    <div>
      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8a96aa', marginBottom: 6 }}>
        Perfis
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {PERFIS_MARCA.map(p => {
          const ativo = valor.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => alternar(p.id)}
              style={{
                padding: '9px 14px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer',
                border: `1px solid ${ativo ? COR[p.id] : '#1e293b'}`,
                background: ativo ? `${COR[p.id]}22` : '#0a1120',
                color: ativo ? COR[p.id] : '#64748b',
              }}
            >
              {ativo ? '✓ ' : ''}{p.nome}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function BadgesPerfis({ perfis, publicacoes }: {
  perfis?: string[] | null;
  publicacoes?: Record<string, { erro?: string | null; publicado_em?: string | null }> | null;
}) {
  const lista = perfis?.length ? perfis : ['pp3d'];
  return (
    <>
      {lista.map(id => {
        const p = PERFIS_MARCA.find(x => x.id === id);
        if (!p) return null;
        const erro = publicacoes?.[id]?.erro;
        return (
          <span key={id} title={erro ?? undefined} style={{
            display: 'inline-block', padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700,
            background: `${COR[p.id]}22`, color: erro ? '#f87171' : COR[p.id], letterSpacing: '0.05em',
          }}>
            {p.nome}{erro ? ' ⚠' : ''}
          </span>
        );
      })}
    </>
  );
}
