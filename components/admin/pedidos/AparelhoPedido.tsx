'use client';
// Dados do aparelho de um pedido/reparação (admin): equipamento, marca, modelo, n.º de série,
// acessórios entregues pelo cliente, problema e apontamentos técnicos (estes só para o admin).
import { useEffect, useState } from 'react';

export const ACESSORIOS_COMUNS = [
  'Carregador', 'Cabo de alimentação', 'Cabo USB', 'Bateria', 'Comando', 'Caixa / embalagem',
  'Capa / bolsa', 'Cartão de memória', 'Bobine de filamento', 'Mesa / placa de impressão', 'Manual',
];

const input: React.CSSProperties = {
  width: '100%', background: '#080c10', border: '1px solid #1e293b', borderRadius: 8,
  padding: '10px 12px', color: '#f1f5f9', fontSize: 14, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit',
};
const label: React.CSSProperties = {
  display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8a96aa', marginBottom: 6,
};

export type DadosAparelho = {
  equipamento: string; aparelho_marca: string; aparelho_modelo: string; aparelho_numero_serie: string;
  aparelho_acessorios: string[]; problema_descricao: string;
};

/** Campos do aparelho (sem botão); usado no detalhe do pedido e no "Novo registo". */
export function CamposAparelho({ v, set, obrigatorio = false }: {
  v: DadosAparelho; set: (p: Partial<DadosAparelho>) => void; obrigatorio?: boolean;
}) {
  const [outro, setOutro] = useState('');
  const tem = (a: string) => v.aparelho_acessorios.includes(a);
  const alternar = (a: string) => set({ aparelho_acessorios: tem(a) ? v.aparelho_acessorios.filter(x => x !== a) : [...v.aparelho_acessorios, a] });
  const juntarOutro = () => {
    const a = outro.trim();
    if (a && !tem(a)) set({ aparelho_acessorios: [...v.aparelho_acessorios, a] });
    setOutro('');
  };
  const extras = v.aparelho_acessorios.filter(a => !ACESSORIOS_COMUNS.includes(a));
  const chip = (a: string, ativo: boolean) => (
    <button key={a} type="button" onClick={() => alternar(a)}
      style={{ padding: '6px 11px', borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: 'pointer',
        background: ativo ? '#164e63' : 'transparent', color: ativo ? '#67e8f9' : '#8a96aa',
        border: `1px solid ${ativo ? '#0e7490' : '#1e293b'}` }}>
      {ativo ? '✓ ' : ''}{a}
    </button>
  );
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div style={{ gridColumn: '1 / -1' }}>
          <label style={label}>Equipamento{obrigatorio ? ' *' : ''}</label>
          <input value={v.equipamento} onChange={e => set({ equipamento: e.target.value })} style={input}
            placeholder="Ex.: Impressora 3D, portátil, aspirador robot…" required={obrigatorio} />
        </div>
        <div>
          <label style={label}>Marca</label>
          <input value={v.aparelho_marca} onChange={e => set({ aparelho_marca: e.target.value })} style={input} placeholder="Ex.: Creality" />
        </div>
        <div>
          <label style={label}>Modelo</label>
          <input value={v.aparelho_modelo} onChange={e => set({ aparelho_modelo: e.target.value })} style={input} placeholder="Ex.: Ender 3 V3 SE" />
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <label style={label}>Número de série</label>
          <input value={v.aparelho_numero_serie} onChange={e => set({ aparelho_numero_serie: e.target.value })}
            style={{ ...input, fontFamily: 'monospace' }} placeholder="S/N" />
        </div>
      </div>

      <div style={{ marginTop: 16 }}>
        <label style={label}>Acessórios entregues</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ACESSORIOS_COMUNS.map(a => chip(a, tem(a)))}
          {extras.map(a => chip(a, true))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input value={outro} onChange={e => setOutro(e.target.value)} style={input} placeholder="Outro acessório…"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); juntarOutro(); } }} />
          <button type="button" onClick={juntarOutro}
            style={{ padding: '0 14px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: 'transparent', color: '#67e8f9', border: '1px solid #164e63', whiteSpace: 'nowrap' }}>
            + Juntar
          </button>
        </div>
      </div>

      <div style={{ marginTop: 16 }}>
        <label style={label}>Descrição do problema</label>
        <textarea value={v.problema_descricao} onChange={e => set({ problema_descricao: e.target.value })} rows={3} style={{ ...input, resize: 'vertical' }} />
      </div>
    </div>
  );
}

/** Secção editável no detalhe do pedido (admin). */
export default function AparelhoPedido({ pedido, onGuardado }: {
  pedido: { id: string; equipamento: string | null; aparelho_marca?: string | null; aparelho_modelo?: string | null;
    aparelho_numero_serie?: string | null; aparelho_acessorios?: string[] | null; problema_descricao: string | null };
  onGuardado: () => void;
}) {
  const inicial = (): DadosAparelho => ({
    equipamento: pedido.equipamento ?? '', aparelho_marca: pedido.aparelho_marca ?? '', aparelho_modelo: pedido.aparelho_modelo ?? '',
    aparelho_numero_serie: pedido.aparelho_numero_serie ?? '', aparelho_acessorios: pedido.aparelho_acessorios ?? [],
    problema_descricao: pedido.problema_descricao ?? '',
  });
  const [v, setV] = useState<DadosAparelho>(inicial);
  const [apont, setApont] = useState('');
  const [apontEm, setApontEm] = useState<string | null>(null);
  const [apontOrig, setApontOrig] = useState('');
  const [estado, setEstado] = useState<'' | 'a_guardar' | 'guardado' | 'erro'>('');
  const [erro, setErro] = useState('');

  useEffect(() => { setV(inicial()); }, [pedido.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    fetch(`/api/admin/pedido/${pedido.id}/aparelho`).then(r => r.ok ? r.json() : null).then(j => {
      if (!j) return;
      setApont(j.apontamentos ?? ''); setApontOrig(j.apontamentos ?? ''); setApontEm(j.apontamentos_em);
    });
  }, [pedido.id]);

  const alterado = JSON.stringify(v) !== JSON.stringify(inicial()) || apont !== apontOrig;

  async function guardar() {
    setEstado('a_guardar'); setErro('');
    const res = await fetch(`/api/admin/pedido/${pedido.id}/aparelho`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...v, apontamentos: apont }),
    });
    if (!res.ok) { setEstado('erro'); setErro((await res.json().catch(() => ({}))).error || 'Erro ao guardar.'); return; }
    setApontOrig(apont); setApontEm(new Date().toISOString());
    setEstado('guardado');
    onGuardado();
  }

  return (
    <div>
      <CamposAparelho v={v} set={p => { setV(x => ({ ...x, ...p })); setEstado(''); }} />

      <div style={{ marginTop: 16 }}>
        <label style={label}>Apontamentos técnicos <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500, color: '#64748b' }}>— só tu vês, nunca vão para o cliente</span></label>
        <textarea value={apont} onChange={e => { setApont(e.target.value); setEstado(''); }} rows={5}
          style={{ ...input, resize: 'vertical', lineHeight: 1.5 }}
          placeholder="Estado em que chegou (riscos, peças em falta…), medições, testes feitos, peças a encomendar…" />
        {apontEm && <p style={{ margin: '4px 0 0', fontSize: 11, color: '#64748b' }}>Última alteração: {new Date(apontEm).toLocaleString('pt-PT')}</p>}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 }}>
        <button type="button" onClick={guardar} disabled={!alterado || estado === 'a_guardar'}
          style={{ padding: '10px 18px', borderRadius: 8, fontSize: 13, fontWeight: 700, border: 'none',
            cursor: alterado ? 'pointer' : 'default', background: alterado ? '#1d4ed8' : '#1e293b', color: alterado ? '#fff' : '#64748b' }}>
          {estado === 'a_guardar' ? 'A guardar…' : 'Guardar dados do aparelho'}
        </button>
        {estado === 'guardado' && !alterado && <span style={{ fontSize: 13, color: '#86efac' }}>✓ Guardado</span>}
        {alterado && estado !== 'a_guardar' && <span style={{ fontSize: 12, color: '#fbbf24' }}>Alterações por guardar</span>}
        {erro && <span style={{ fontSize: 13, color: '#f87171' }}>{erro}</span>}
      </div>
    </div>
  );
}
