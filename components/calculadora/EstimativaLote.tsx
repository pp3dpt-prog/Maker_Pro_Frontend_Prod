'use client';

// Vários STL/3MF de uma vez → gramas, tempo, purga, custo e PVP de cada um, sem passar pelo slicer.
// Usa a entrada atual da calculadora (perfis de impressora, custos gerais e 1.º filamento) como base.
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import type { EntradaCalc } from '@/lib/calculadoraCustos';
import { estimarPecas, configDeEntrada, custoDaEstimativa, fmtMin, type Estimativa } from '@/lib/estimativaImpressao';
import { lerModelo3d } from '@/lib/lerModelo3d';

type Linha = { id: number; nome: string; est: Estimativa | null; erro?: string; avisos: string[]; porPlaca: number; pecas: Parameters<typeof estimarPecas>[0] };

const eur = (v: number) => v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const num = (v: number, d = 1) => v.toLocaleString('pt-PT', { maximumFractionDigits: d, minimumFractionDigits: d });
const th: CSSProperties = { textAlign: 'left', fontSize: 11, fontWeight: 700, color: '#8a96aa', padding: '6px 8px', borderBottom: '1px solid #1e293b', whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '8px', borderBottom: '1px solid #1e293b', fontSize: 14, color: '#cbd5e1', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

export default function EstimativaLote({ base, onUsar, card, btn, ghost, h2, sub }: {
  base: EntradaCalc;
  onUsar: (nome: string, est: Estimativa, porPlaca: number) => void;
  card: CSSProperties; btn: CSSProperties; ghost: CSSProperties; h2: CSSProperties; sub: CSSProperties;
}) {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [aLer, setALer] = useState(0);
  const [arrastar, setArrastar] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const cfg = useMemo(() => configDeEntrada(base), [base]);

  // reestima quando os perfis (altura de camada, enchimento, calibração…) mudam
  const calc = useMemo(() => linhas.map((l) => {
    const est = l.erro ? null : estimarPecas(l.pecas, cfg);
    return { ...l, est, r: est ? custoDaEstimativa(base, est, l.porPlaca) : null };
  }), [linhas, cfg, base]);

  async function adicionar(files: FileList | File[]) {
    const lista = Array.from(files).filter((f) => /\.(stl|3mf)$/i.test(f.name));
    if (!lista.length) return;
    setALer((n) => n + lista.length);
    for (const f of lista) {
      const id = ++seq.current;
      try {
        if (f.size > 150 * 1024 * 1024) throw new Error('Ficheiro com mais de 150 MB.');
        const m = await lerModelo3d(f);
        setLinhas((ls) => [...ls, { id, nome: f.name.replace(/\.(stl|3mf)$/i, ''), est: null, avisos: m.avisos, porPlaca: 1, pecas: m.pecas,
          erro: m.pecas.length ? undefined : 'Sem malhas no ficheiro.' }]);
      } catch (err) {
        setLinhas((ls) => [...ls, { id, nome: f.name, est: null, avisos: [], porPlaca: 1, pecas: [], erro: (err as Error).message || 'Não foi possível ler.' }]);
      } finally {
        setALer((n) => n - 1);
      }
    }
  }

  function exportarCsv() {
    const cab = ['Ficheiro', 'Peças por placa', 'Dimensões (mm)', 'Cores', 'Gramas por peça', 'Purga (g)', 'Tempo por peça (min)', 'Custo por peça (€)', 'PVP aconselhado (€)'];
    const linhasCsv = calc.filter((l) => l.est && l.r).map((l) => [
      l.nome, l.porPlaca, l.est!.dimensoes.map((d) => d.toFixed(1)).join(' x '), l.est!.porCor.length,
      num(l.est!.gramas), num(l.est!.purgaG), num(l.est!.minutos, 0), num(l.r!.custo, 2), num(l.r!.final, 2),
    ]);
    const esc = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = '﻿' + [cab, ...linhasCsv].map((r) => r.map(esc).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'estimativa-custos.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <section style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          <h2 style={h2}>Estimar vários ficheiros</h2>
          <p style={sub}>Arrasta STL ou 3MF (vários de uma vez). Estimativa sem slicer: costuma ficar a 15–25 % do real — afina com a calibração no perfil da impressora.</p>
        </div>
        {calc.some((l) => l.est) && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={ghost} onClick={exportarCsv}>Exportar Excel (CSV)</button>
            <button type="button" style={ghost} onClick={() => setLinhas([])}>Limpar</button>
          </div>
        )}
      </div>

      <div role="button" tabIndex={0}
        onClick={() => inp.current?.click()}
        onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); inp.current?.click(); } }}
        onDragOver={(ev) => { ev.preventDefault(); setArrastar(true); }}
        onDragLeave={() => setArrastar(false)}
        onDrop={(ev) => { ev.preventDefault(); setArrastar(false); adicionar(ev.dataTransfer.files); }}
        style={{ border: `2px dashed ${arrastar ? '#60a5fa' : '#1e40af'}`, background: arrastar ? 'rgba(37,99,235,0.1)' : 'transparent', borderRadius: 12, padding: '22px 16px', textAlign: 'center', color: '#94a3b8', fontSize: 14, cursor: 'pointer' }}>
        {aLer > 0 ? `A ler ${aLer} ficheiro${aLer > 1 ? 's' : ''}…` : 'Larga aqui os ficheiros .stl / .3mf ou clica para escolher'}
        <input ref={inp} type="file" accept=".stl,.3mf" multiple hidden onChange={(ev) => { if (ev.target.files) adicionar(ev.target.files); ev.target.value = ''; }} />
      </div>

      {calc.length > 0 && (
        <div style={{ overflowX: 'auto', marginTop: 14 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={th}>Ficheiro</th><th style={th}>Por placa</th><th style={th}>Tamanho (mm)</th><th style={th}>Cores</th>
                <th style={{ ...th, textAlign: 'right' }}>Gramas</th><th style={{ ...th, textAlign: 'right' }}>Tempo</th>
                <th style={{ ...th, textAlign: 'right' }}>Custo</th><th style={{ ...th, textAlign: 'right' }}>PVP</th><th style={th} />
              </tr>
            </thead>
            <tbody>
              {calc.map((l) => (
                <tr key={l.id}>
                  <td style={{ ...td, whiteSpace: 'normal', maxWidth: 220, color: '#f1f5f9', fontWeight: 600 }}>
                    {l.nome}
                    {(l.erro || l.avisos.length > 0) && <div style={{ fontSize: 11, fontWeight: 500, color: l.erro ? '#f87171' : '#fbbf24' }}>{l.erro ?? l.avisos.join(' ')}</div>}
                  </td>
                  <td style={td}>
                    <input type="number" min={1} step={1} aria-label={`Peças por placa de ${l.nome}`} value={l.porPlaca}
                      onChange={(ev) => setLinhas((ls) => ls.map((x) => (x.id === l.id ? { ...x, porPlaca: Math.max(1, Math.round(Number(ev.target.value) || 1)) } : x)))}
                      style={{ width: 56, background: '#0a1120', border: '1px solid #1e293b', borderRadius: 6, padding: '6px 8px', color: '#f1f5f9', fontSize: 14 }} />
                  </td>
                  <td style={td}>{l.est ? l.est.dimensoes.map((d) => d.toFixed(0)).join('×') : '—'}</td>
                  <td style={td}>
                    {l.est?.porCor.map((c) => <span key={c.cor} title={`${c.cor} · ${num(c.gramas)} g`} style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: c.cor, border: '1px solid #334155', marginRight: 3, verticalAlign: 'middle' }} />)}
                  </td>
                  <td style={{ ...td, textAlign: 'right' }}>{l.est ? `${num(l.est.gramas)} g` : '—'}{l.est && l.est.purgaG > 0 && <div style={{ fontSize: 11, color: '#8a96aa' }}>+{num(l.est.purgaG)} g purga</div>}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{l.est ? fmtMin(l.est.minutos) : '—'}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{l.r ? eur(l.r.custo) : '—'}</td>
                  <td style={{ ...td, textAlign: 'right', color: '#f1f5f9', fontWeight: 800 }}>{l.r ? eur(l.r.final) : '—'}</td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    {l.est && <button type="button" style={{ ...btn, padding: '6px 10px', minHeight: 0, fontSize: 12 }} onClick={() => onUsar(l.nome, l.est!, l.porPlaca)}>Usar na calculadora</button>}
                    <button type="button" aria-label={`Remover ${l.nome}`} onClick={() => setLinhas((ls) => ls.filter((x) => x.id !== l.id))}
                      style={{ marginLeft: 6, background: 'transparent', border: 'none', color: '#8a96aa', fontSize: 18, cursor: 'pointer' }}>×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ fontSize: 11, color: '#8a96aa', margin: '8px 0 0' }}>
            Gramas, tempo e custo por peça; o PVP usa a margem, IVA e extras que tens nesta calculadora. Camada {cfg.alturaCamada} mm · enchimento {cfg.enchimentoPct}% · {cfg.material}.
          </p>
        </div>
      )}
    </section>
  );
}
