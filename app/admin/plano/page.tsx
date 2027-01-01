'use client';
// Admin — Plano anual: orçamento, objetivos, KPIs, campanhas, riscos e tarefas do ano (prod_plano_*),
// editáveis no sítio para ir revendo ao longo do ano, com o previsto comparado com o real da carteira
// e um registo datado das revisões. SQL: scripts/sql/plano_anual.sql.
import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { s } from '@/app/admin/loja/_ui';
import { confirmar, avisar } from '@/lib/admin/dialogo';
import {
  type Item, type Ano, type Revisao, type Seccao, type Real, type Alteracao,
  MARCAS, ESTADOS, NIVEIS, TRIMESTRES, NOME_T,
  euros, totalReceita, previstoT,
  carregarPlano, anosComPlano, guardarItem, novoItem, apagarItem, guardarAno, copiarPlano,
  novaRevisao, apagarRevisao, carregarReal, carregarHistorico,
} from '@/components/admin/plano/dados';

type Aba = 'resumo' | 'orcamento' | 'objetivos' | 'marketing' | 'kpis' | 'riscos' | 'tarefas' | 'revisoes' | 'historico';
const ABAS: [Aba, string][] = [
  ['resumo', '📊 Resumo'], ['orcamento', '💶 Orçamento'], ['objetivos', '🎯 Objetivos'], ['marketing', '📣 Marketing'],
  ['kpis', '📈 KPIs'], ['riscos', '⚠️ Riscos'], ['tarefas', '✅ Tarefas'], ['revisoes', '📝 Revisões'], ['historico', '🕘 Histórico'],
];

// Nomes legíveis para o histórico de alterações
const NOME_SECCAO: Record<string, string> = {
  receita: 'Receita', custo: 'Custo', marketing: 'Marketing', investimento: 'Investimento', objetivo: 'Objetivo',
  kpi: 'KPI', campanha: 'Campanha', risco: 'Risco', tarefa: 'Tarefa',
};
const NOME_CAMPO: Record<string, string> = {
  nome: 'Nome', detalhe: 'Detalhe', marca: 'Marca', meta: 'Meta', meta_texto: 'Meta (texto)', atual: 'Atual',
  t1: 'T1', t2: 'T2', t3: 'T3', t4: 'T4', trimestre: 'Trimestre', nivel: 'Nível', estado: 'Estado', ordem: 'Ordem',
  seccao: 'Secção', titulo: 'Título', resumo: 'Resumo', doc_url: 'Ligação do documento', data: 'Data', texto: 'Texto',
};
const valorLegivel = (campo: string | null, v: string | null) => {
  if (v == null || v === '') return '—';
  if (campo === 'marca') return MARCAS[v as keyof typeof MARCAS]?.[0] ?? v;
  if (campo === 'estado') return ESTADOS[v as keyof typeof ESTADOS]?.[0] ?? v;
  if (campo === 'nivel') return NIVEIS[v as keyof typeof NIVEIS]?.[0] ?? v;
  if (campo === 'trimestre') return `T${v}`;
  if (campo && ['meta', 'atual', 't1', 't2', 't3', 't4'].includes(campo) && !Number.isNaN(Number(v))) return Number(v).toLocaleString('pt-PT');
  return v.length > 140 ? v.slice(0, 140) + '…' : v;
};
const fmtQuando = (iso: string) => new Date(iso).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

type TipoCol = 'texto' | 'longo' | 'num' | 'marca' | 'estado' | 'nivel' | 'trimestre';
interface Col { campo: keyof Item; rotulo: string; tipo: TipoCol; largura?: number | string }
interface Extra { rotulo: string; render: (i: Item) => ReactNode; largura?: number }

const hoje = () => new Date().toISOString().slice(0, 10);
const fmtData = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pt-PT');
const cellInput: CSSProperties = { ...s.input, padding: '7px 9px', fontSize: 13, background: 'transparent', border: '1px solid transparent' };
const tdc: CSSProperties = { ...s.td, padding: '6px 8px', verticalAlign: 'top' };
const thc: CSSProperties = { ...s.th, padding: '10px 8px' };
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

// ── Célula editável (grava ao sair do campo ou ao escolher) ─────────────────
function Celula({ item, col, onSaved }: { item: Item; col: Col; onSaved: (i: Item) => void }) {
  const original = item[col.campo];
  const paraTexto = (v: unknown) => (v == null ? '' : String(v));
  const [v, setV] = useState(paraTexto(original));
  useEffect(() => { setV(paraTexto(original)); }, [original]);

  const gravar = async (texto: string) => {
    let valor: string | number | null = texto.trim() === '' ? null : texto;
    if (col.tipo === 'num' || col.tipo === 'trimestre') {
      valor = valor == null ? null : Number(String(valor).replace(/\s/g, '').replace(',', '.'));
      if (valor != null && Number.isNaN(valor)) { setV(paraTexto(original)); return; }
    }
    if (col.campo === 'nome' && valor == null) valor = '';
    if (valor === (original ?? null)) return;
    const { error } = await guardarItem(item.id, { [col.campo]: valor } as Partial<Item>);
    if (error) { await avisar(`Não foi possível gravar: ${error.message}`); setV(paraTexto(original)); return; }
    onSaved({ ...item, [col.campo]: valor } as Item);
  };

  const foco = (e: React.FocusEvent<HTMLElement>) => { e.currentTarget.style.border = '1px solid #1e293b'; e.currentTarget.style.background = '#0a1120'; };
  const sai = (e: React.FocusEvent<HTMLElement>) => { e.currentTarget.style.border = '1px solid transparent'; e.currentTarget.style.background = 'transparent'; };

  const opcoes: Record<string, Record<string, [string, string]>> = { marca: MARCAS, estado: ESTADOS, nivel: NIVEIS };
  if (col.tipo === 'marca' || col.tipo === 'estado' || col.tipo === 'nivel' || col.tipo === 'trimestre') {
    const lista: [string, string, string][] = col.tipo === 'trimestre'
      ? TRIMESTRES.map(t => [String(t), `T${t}`, '#cbd5e1'])
      : Object.entries(opcoes[col.tipo]).map(([k, [rot, cor]]) => [k, rot, cor]);
    const cor = lista.find(o => o[0] === v)?.[2] ?? '#94a3b8';
    return (
      <select value={v} onChange={e => { setV(e.target.value); gravar(e.target.value); }}
        style={{ ...cellInput, width: 'auto', color: cor, fontWeight: 700, cursor: 'pointer' }}>
        <option value="">—</option>
        {lista.map(([k, rot]) => <option key={k} value={k} style={{ color: '#f1f5f9' }}>{rot}</option>)}
      </select>
    );
  }
  if (col.tipo === 'longo') {
    return <textarea value={v} rows={Math.min(4, Math.max(1, Math.ceil(v.length / 60)))} onChange={e => setV(e.target.value)}
      onFocus={foco} onBlur={e => { sai(e); gravar(v); }} style={{ ...cellInput, resize: 'vertical', lineHeight: 1.45 }} />;
  }
  return <input value={v} inputMode={col.tipo === 'num' ? 'decimal' : undefined} onChange={e => setV(e.target.value)}
    onFocus={foco} onBlur={e => { sai(e); gravar(v); }}
    onKeyDown={e => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); }}
    style={{ ...cellInput, textAlign: col.tipo === 'num' ? 'right' : 'left' }} />;
}

// ── Tabela editável de uma secção ───────────────────────────────────────────
function Tabela({ titulo, nota, seccao, itens, cols, extras = [], rodape, onChange, onAdd, onDelete }: {
  titulo: string; nota?: string; seccao: Seccao; itens: Item[]; cols: Col[]; extras?: Extra[]; rodape?: ReactNode;
  onChange: (i: Item) => void; onAdd: (s: Seccao) => void; onDelete: (i: Item) => void;
}) {
  return (
    <section style={{ marginBottom: 28 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{titulo}</h2>
          {nota && <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#8a96aa' }}>{nota}</p>}
        </div>
        <button onClick={() => onAdd(seccao)} style={{ ...s.btnGhost, padding: '7px 12px', fontSize: 12 }}>+ Adicionar linha</button>
      </div>
      <div style={{ ...s.tableWrap, overflowX: 'auto' }}>
        <table style={s.table}>
          <thead style={s.thead}>
            <tr>
              {cols.map(c => <th key={String(c.campo)} style={{ ...thc, width: c.largura, textAlign: c.tipo === 'num' ? 'right' : 'left' }}>{c.rotulo}</th>)}
              {extras.map(x => <th key={x.rotulo} style={{ ...thc, width: x.largura, textAlign: 'right' }}>{x.rotulo}</th>)}
              <th style={{ ...thc, width: 36 }} />
            </tr>
          </thead>
          <tbody>
            {itens.map(i => (
              <tr key={i.id}>
                {cols.map(c => <td key={String(c.campo)} style={tdc}><Celula item={i} col={c} onSaved={onChange} /></td>)}
                {extras.map(x => <td key={x.rotulo} style={{ ...tdc, textAlign: 'right', paddingTop: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>{x.render(i)}</td>)}
                <td style={{ ...tdc, paddingTop: 10 }}>
                  <button title="Apagar linha" onClick={() => onDelete(i)} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: 14 }}>✕</button>
                </td>
              </tr>
            ))}
            {!itens.length && <tr><td colSpan={cols.length + extras.length + 1} style={{ ...s.td, color: '#64748b' }}>Sem linhas.</td></tr>}
          </tbody>
          {rodape}
        </table>
      </div>
    </section>
  );
}

function Barra({ valor, total, cor = '#3b82f6' }: { valor: number; total: number; cor?: string }) {
  const p = Math.min(100, pct(valor, total));
  return (
    <div style={{ background: '#1e293b', borderRadius: 20, height: 8, overflow: 'hidden', minWidth: 80 }}>
      <div style={{ width: `${p}%`, height: '100%', background: p >= 100 ? '#34d399' : cor, borderRadius: 20 }} />
    </div>
  );
}

export default function AdminPlanoPage() {
  const [anos, setAnos] = useState<number[]>([]);
  const [ano, setAno] = useState<number>(new Date().getFullYear());
  const [info, setInfo] = useState<Ano | null>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [revisoes, setRevisoes] = useState<Revisao[]>([]);
  const [real, setReal] = useState<Real | null>(null);
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(true);
  const [aba, setAba] = useState<Aba>('resumo');
  const [resumo, setResumo] = useState('');
  const [revData, setRevData] = useState(hoje());
  const [revTexto, setRevTexto] = useState('');
  const [historico, setHistorico] = useState<Alteracao[] | null>(null);
  const [histErro, setHistErro] = useState('');
  const [histFiltro, setHistFiltro] = useState('');

  // O histórico só é lido quando se abre o separador (e sempre que se volta a ele)
  useEffect(() => {
    if (aba !== 'historico') return;
    let vivo = true;
    setHistorico(null);
    carregarHistorico(ano).then(r => { if (vivo) { setHistorico(r.alteracoes); setHistErro(r.erro ?? ''); } });
    return () => { vivo = false; };
  }, [aba, ano]);

  const carregar = useCallback(async (a: number) => {
    setLoading(true);
    const [p, lista, r] = await Promise.all([carregarPlano(a), anosComPlano(), carregarReal(a)]);
    setInfo(p.ano); setItens(p.itens); setRevisoes(p.revisoes); setResumo(p.ano?.resumo ?? '');
    setAnos(lista); setReal(r);
    setErro(p.erro ?? r.erro ?? '');
    setLoading(false);
  }, []);
  useEffect(() => { carregar(ano); }, [ano, carregar]);

  const de = useCallback((sec: Seccao) => itens.filter(i => i.seccao === sec).sort((a, b) => a.ordem - b.ordem), [itens]);
  const mudar = (i: Item) => setItens(prev => prev.map(x => (x.id === i.id ? i : x)));
  const adicionar = async (sec: Seccao) => {
    const ordem = Math.max(0, ...de(sec).map(i => i.ordem)) + 1;
    const { data, error } = await novoItem(ano, sec, ordem);
    if (error) { await avisar(`Não foi possível adicionar: ${error.message}`); return; }
    setItens(prev => [...prev, data as Item]);
  };
  const apagar = async (i: Item) => {
    if (!(await confirmar(`Apagar "${i.nome || 'linha sem nome'}"?`, { ok: 'Apagar', perigo: true }))) return;
    const { error } = await apagarItem(i.id);
    if (error) { await avisar(error.message); return; }
    setItens(prev => prev.filter(x => x.id !== i.id));
  };
  const props = { onChange: mudar, onAdd: adicionar, onDelete: apagar };

  // ── Totais do previsto ──
  const receitas = de('receita');
  const custos = de('custo');
  const mkt = de('marketing');
  const invest = de('investimento');
  const objetivos = de('objetivo');
  const prevMarcaT = (m: 'pp3d' | 'pptronica', t: number) => receitas.filter(i => i.marca === m).reduce((a, i) => a + previstoT(i, t), 0);
  const recPrev = receitas.reduce((a, i) => a + totalReceita(i), 0);
  const custoAno = custos.reduce((a, i) => a + (i.meta ?? 0), 0);
  const mktAno = mkt.reduce((a, i) => a + (i.meta ?? 0), 0);
  const invAno = invest.filter(i => i.estado !== 'cancelado').reduce((a, i) => a + (i.meta ?? 0), 0);
  const resultadoPrev = recPrev - custoAno - mktAno - invAno;
  const despPrevT = (t: number) => (custoAno + mktAno) / 4 + invest.filter(i => i.trimestre === t && i.estado !== 'cancelado').reduce((a, i) => a + (i.meta ?? 0), 0);

  const realRec = real ? [...real.receita.pp3d, ...real.receita.pptronica].reduce((a, v) => a + v, 0) : 0;
  const realDesp = real ? real.despesa.reduce((a, v) => a + v, 0) : 0;
  const realMkt = real ? real.publicidade.reduce((a, v) => a + v, 0) : 0;
  const tAtual = new Date().getFullYear() === ano ? Math.floor(new Date().getMonth() / 3) + 1 : ano < new Date().getFullYear() ? 4 : 0;
  const recPrevAteHoje = TRIMESTRES.filter(t => t <= tAtual).reduce((a, t) => a + prevMarcaT('pp3d', t) + prevMarcaT('pptronica', t), 0);

  const criarAnoSeguinte = async () => {
    const maior = Math.max(ano, ...anos);
    if (!(await confirmar(`Criar o plano de ${maior + 1} a partir de uma cópia do de ${maior}?\nOs estados e o progresso voltam ao início.`, { ok: 'Criar' }))) return;
    const { error } = await copiarPlano(maior, maior + 1);
    if (error) { await avisar(error.message); return; }
    setAno(maior + 1);
  };

  const kpi = (label: string, valor: string, sub?: string, cor = '#f1f5f9') => (
    <div style={{ ...s.card, padding: 18 }}>
      <p style={{ ...s.label, margin: 0 }}>{label}</p>
      <p style={{ fontSize: 22, fontWeight: 800, margin: '8px 0 0', color: cor }}>{valor}</p>
      {sub && <p style={{ margin: '4px 0 0', fontSize: 12, color: '#8a96aa' }}>{sub}</p>}
    </div>
  );

  const linhaTrim = (rotulo: string, prev: (t: number) => number, realT: ((t: number) => number) | null, destaque = false) => {
    const totP = TRIMESTRES.reduce((a, t) => a + prev(t), 0);
    const totR = realT ? TRIMESTRES.reduce((a, t) => a + realT(t), 0) : 0;
    const st: CSSProperties = { ...s.td, padding: '10px 12px', fontWeight: destaque ? 800 : 500, textAlign: 'right' };
    return (
      <tr>
        <td style={{ ...st, textAlign: 'left' }}>{rotulo}</td>
        {TRIMESTRES.map(t => (
          <td key={t} style={st}>
            <div>{euros(prev(t))}</div>
            {realT && <div style={{ fontSize: 12, color: t <= tAtual ? (realT(t) >= prev(t) ? '#34d399' : '#fbbf24') : '#64748b' }}>real {euros(realT(t))}</div>}
          </td>
        ))}
        <td style={st}>
          <div>{euros(totP)}</div>
          {realT && <div style={{ fontSize: 12, color: '#8a96aa' }}>real {euros(totR)} ({pct(totR, totP)}%)</div>}
        </td>
      </tr>
    );
  };

  return (
    <div style={s.page}>
      <div style={{ ...s.wrap, maxWidth: 1200 }}>
        <Link href="/admin" style={{ ...s.btnGhost, marginBottom: 20 }}>← Admin</Link>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div>
            <h1 style={s.h1}>🎯 Plano anual {ano}</h1>
            <p style={s.sub}>{info?.titulo ?? 'Orçamento, objetivos e marketing da PP3D e da PPtronica'} — edita diretamente; cada alteração grava logo.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select value={ano} onChange={e => setAno(Number(e.target.value))} style={{ ...s.input, width: 'auto' }}>
              {[...new Set([...anos, ano])].sort((a, b) => b - a).map(a => <option key={a} value={a}>{a}</option>)}
            </select>
            <button onClick={criarAnoSeguinte} style={s.btnGhost}>+ Plano do ano seguinte</button>
          </div>
        </div>

        {erro && <p style={{ color: '#f87171', fontSize: 13 }}>Erro: {erro}{/relation|does not exist/i.test(erro) ? ' — corre scripts/sql/plano_anual.sql no Supabase.' : ''}</p>}
        {!loading && !info && !erro && (
          <div style={{ ...s.card, marginBottom: 20 }}>
            Ainda não há plano para {ano}. Usa “+ Plano do ano seguinte” para copiar o último, ou corre scripts/sql/plano_anual.sql para criar o de 2027.
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '4px 0 22px', borderBottom: '1px solid #1e293b', paddingBottom: 10 }}>
          {ABAS.map(([k, rot]) => (
            <button key={k} onClick={() => setAba(k)} style={{
              ...s.btnGhost, padding: '8px 14px', fontSize: 13,
              background: aba === k ? '#1e293b' : 'transparent', color: aba === k ? '#f1f5f9' : '#94a3b8',
            }}>{rot}</button>
          ))}
        </div>

        {loading ? <p style={{ color: '#8a96aa' }}>A carregar…</p> : info && (
          <>
            {aba === 'resumo' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14, marginBottom: 22 }}>
                  {kpi('Receita prevista', euros(recPrev), 'sem IVA, ano inteiro')}
                  {kpi('Receita registada', euros(realRec), tAtual ? `${pct(realRec, recPrevAteHoje)}% do previsto até ao T${tAtual}` : 'o ano ainda não começou', realRec >= recPrevAteHoje && tAtual ? '#34d399' : '#fbbf24')}
                  {kpi('Custos previstos', euros(custoAno + mktAno), `inclui ${euros(mktAno)} de marketing`)}
                  {kpi('Despesas registadas', euros(realDesp), `publicidade: ${euros(realMkt)}`)}
                  {kpi('Investimento', euros(invAno), invest.map(i => `${i.nome}: ${ESTADOS[i.estado ?? 'por_fazer'][0].toLowerCase()}`).join(' · ') || '—')}
                  {kpi('Resultado previsto', euros(resultadoPrev), 'antes da remuneração dos sócios', resultadoPrev >= 0 ? '#34d399' : '#f87171')}
                </div>

                <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800 }}>Previsto e real por trimestre</h2>
                <div style={{ ...s.tableWrap, overflowX: 'auto', marginBottom: 8 }}>
                  <table style={s.table}>
                    <thead style={s.thead}>
                      <tr>
                        <th style={thc} />
                        {TRIMESTRES.map(t => <th key={t} style={{ ...thc, textAlign: 'right', color: t === tAtual ? '#60a5fa' : undefined }}>{NOME_T[t]}</th>)}
                        <th style={{ ...thc, textAlign: 'right' }}>Ano</th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhaTrim('Receita PP3D', t => prevMarcaT('pp3d', t), t => real?.receita.pp3d[t - 1] ?? 0)}
                      {linhaTrim('Receita PPtronica', t => prevMarcaT('pptronica', t), t => real?.receita.pptronica[t - 1] ?? 0)}
                      {linhaTrim('Receita total', t => prevMarcaT('pp3d', t) + prevMarcaT('pptronica', t), t => (real?.receita.pp3d[t - 1] ?? 0) + (real?.receita.pptronica[t - 1] ?? 0), true)}
                      {linhaTrim('Despesas (custos + marketing + investimento)', despPrevT, t => real?.despesa[t - 1] ?? 0)}
                      {linhaTrim('Marketing pago', () => mktAno / 4, t => real?.publicidade[t - 1] ?? 0)}
                    </tbody>
                  </table>
                </div>
                <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 26px' }}>
                  O real vem da Carteira ({real?.linhas ?? 0} movimentos em {ano}). Receitas de reparações (referência REP-… ou categoria de reparação) contam para a PPtronica; as restantes para a PP3D. Marketing real = despesas com categoria “publicidade”.
                </p>

                <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800 }}>Objetivos</h2>
                <div style={{ ...s.card, padding: 18, marginBottom: 26, display: 'grid', gap: 12 }}>
                  {objetivos.map(o => (
                    <div key={o.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 110px) 1fr minmax(120px, 200px) 110px', gap: 12, alignItems: 'center', fontSize: 13.5 }}>
                      <span style={{ color: MARCAS[o.marca ?? 'ambas'][1], fontWeight: 700, fontSize: 12 }}>{MARCAS[o.marca ?? 'ambas'][0]}</span>
                      <span>{o.nome} <span style={{ color: '#64748b' }}>· {o.meta_texto}</span></span>
                      {o.meta ? <Barra valor={o.atual ?? 0} total={o.meta} /> : <span />}
                      <span style={{ textAlign: 'right', color: '#8a96aa' }}>{o.atual != null ? `${(o.atual).toLocaleString('pt-PT')} de ${(o.meta ?? 0).toLocaleString('pt-PT')}` : '—'}</span>
                    </div>
                  ))}
                  {!objetivos.length && <span style={{ color: '#64748b' }}>Sem objetivos.</span>}
                </div>

                <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800 }}>Sumário</h2>
                <textarea value={resumo} onChange={e => setResumo(e.target.value)} rows={9}
                  onBlur={async () => { if (resumo !== (info.resumo ?? '')) { const { error } = await guardarAno(ano, { resumo }); if (error) await avisar(error.message); else setInfo({ ...info, resumo }); } }}
                  style={{ ...s.input, lineHeight: 1.6, resize: 'vertical' }} />
                {info.doc_url && <p style={{ fontSize: 13, margin: '10px 0 0' }}><a href={info.doc_url} target="_blank" rel="noopener noreferrer" style={{ color: '#60a5fa' }}>Abrir o documento original do plano ↗</a></p>}
              </>
            )}

            {aba === 'orcamento' && (
              <>
                <Tabela titulo="Receita prevista por trimestre (€, sem IVA)" seccao="receita" itens={receitas} {...props}
                  cols={[
                    { campo: 'marca', rotulo: 'Marca', tipo: 'marca', largura: 110 },
                    { campo: 'nome', rotulo: 'Linha de negócio', tipo: 'texto' },
                    { campo: 't1', rotulo: 'T1', tipo: 'num', largura: 90 }, { campo: 't2', rotulo: 'T2', tipo: 'num', largura: 90 },
                    { campo: 't3', rotulo: 'T3', tipo: 'num', largura: 90 }, { campo: 't4', rotulo: 'T4', tipo: 'num', largura: 90 },
                  ]}
                  extras={[{ rotulo: 'Ano', render: i => euros(totalReceita(i)), largura: 100 }]}
                  rodape={<tfoot><tr><td colSpan={2} style={{ ...s.td, fontWeight: 800 }}>Total</td>
                    {TRIMESTRES.map(t => <td key={t} style={{ ...s.td, textAlign: 'right', fontWeight: 800 }}>{euros(prevMarcaT('pp3d', t) + prevMarcaT('pptronica', t))}</td>)}
                    <td style={{ ...s.td, textAlign: 'right', fontWeight: 800 }}>{euros(recPrev)}</td><td style={s.td} /></tr></tfoot>} />
                <Tabela titulo="Custos de funcionamento (€ por ano)" seccao="custo" itens={custos} {...props}
                  cols={[
                    { campo: 'nome', rotulo: 'Rubrica', tipo: 'texto' },
                    { campo: 'meta', rotulo: 'Valor anual', tipo: 'num', largura: 120 },
                    { campo: 'detalhe', rotulo: 'Base do cálculo', tipo: 'longo' },
                  ]}
                  rodape={<tfoot><tr><td style={{ ...s.td, fontWeight: 800 }}>Total (sem marketing)</td><td style={{ ...s.td, textAlign: 'right', fontWeight: 800 }}>{euros(custoAno)}</td><td colSpan={2} style={s.td} /></tr></tfoot>} />
                <Tabela titulo="Marketing (€ por ano)" seccao="marketing" itens={mkt} {...props}
                  cols={[
                    { campo: 'nome', rotulo: 'Rubrica', tipo: 'texto' },
                    { campo: 'marca', rotulo: 'Marca', tipo: 'marca', largura: 110 },
                    { campo: 'meta', rotulo: 'Valor anual', tipo: 'num', largura: 120 },
                    { campo: 'detalhe', rotulo: 'Notas', tipo: 'longo' },
                  ]}
                  extras={[{ rotulo: 'Por mês', render: i => euros((i.meta ?? 0) / 12), largura: 90 }]}
                  rodape={<tfoot><tr><td colSpan={2} style={{ ...s.td, fontWeight: 800 }}>Total · {pct(mktAno, recPrev)}% da receita</td><td style={{ ...s.td, textAlign: 'right', fontWeight: 800 }}>{euros(mktAno)}</td><td colSpan={3} style={s.td} /></tr></tfoot>} />
                <Tabela titulo="Investimento" seccao="investimento" itens={invest} {...props}
                  cols={[
                    { campo: 'nome', rotulo: 'O quê', tipo: 'texto' },
                    { campo: 'meta', rotulo: 'Valor', tipo: 'num', largura: 110 },
                    { campo: 'trimestre', rotulo: 'Quando', tipo: 'trimestre', largura: 90 },
                    { campo: 'estado', rotulo: 'Estado', tipo: 'estado', largura: 130 },
                    { campo: 'detalhe', rotulo: 'Condição', tipo: 'longo' },
                  ]} />
                <div style={{ ...s.card, padding: 18, display: 'flex', flexWrap: 'wrap', gap: 24, fontSize: 14 }}>
                  <span>Receita <b>{euros(recPrev)}</b></span>
                  <span>− Custos <b>{euros(custoAno)}</b></span>
                  <span>− Marketing <b>{euros(mktAno)}</b></span>
                  <span>− Investimento <b>{euros(invAno)}</b></span>
                  <span>= Resultado <b style={{ color: resultadoPrev >= 0 ? '#34d399' : '#f87171' }}>{euros(resultadoPrev)}</b></span>
                </div>
              </>
            )}

            {aba === 'objetivos' && (
              <Tabela titulo="Objetivos do ano" nota="Atualiza a coluna “Atual” nas revisões; a barra compara-a com a meta numérica." seccao="objetivo" itens={objetivos} {...props}
                cols={[
                  { campo: 'marca', rotulo: 'Marca', tipo: 'marca', largura: 110 },
                  { campo: 'nome', rotulo: 'Objetivo', tipo: 'texto' },
                  { campo: 'meta_texto', rotulo: 'Meta', tipo: 'texto', largura: 170 },
                  { campo: 'meta', rotulo: 'Meta (nº)', tipo: 'num', largura: 95 },
                  { campo: 'atual', rotulo: 'Atual', tipo: 'num', largura: 95 },
                ]}
                extras={[{ rotulo: 'Progresso', largura: 150, render: i => i.meta ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Barra valor={i.atual ?? 0} total={i.meta} /><span style={{ fontSize: 12 }}>{pct(i.atual ?? 0, i.meta)}%</span></div>
                ) : '—' }]} />
            )}

            {aba === 'marketing' && (
              <>
                <Tabela titulo="Campanhas por trimestre" seccao="campanha" itens={de('campanha').sort((a, b) => (a.trimestre ?? 9) - (b.trimestre ?? 9) || a.ordem - b.ordem)} {...props}
                  cols={[
                    { campo: 'trimestre', rotulo: 'Trimestre', tipo: 'trimestre', largura: 90 },
                    { campo: 'nome', rotulo: 'Campanha', tipo: 'texto' },
                    { campo: 'marca', rotulo: 'Marca', tipo: 'marca', largura: 110 },
                    { campo: 'detalhe', rotulo: 'Canais', tipo: 'texto', largura: 230 },
                    { campo: 'estado', rotulo: 'Estado', tipo: 'estado', largura: 130 },
                  ]} />
                <p style={{ fontSize: 13, color: '#8a96aa' }}>O orçamento de marketing está no separador Orçamento. Para publicar e medir: <Link href="/admin/marketing" style={{ color: '#60a5fa' }}>Admin › Marketing</Link>.</p>
              </>
            )}

            {aba === 'kpis' && (
              <Tabela titulo="Indicadores revistos todos os meses" seccao="kpi" itens={de('kpi')} {...props}
                cols={[
                  { campo: 'nome', rotulo: 'Indicador', tipo: 'texto' },
                  { campo: 'marca', rotulo: 'Marca', tipo: 'marca', largura: 110 },
                  { campo: 'meta_texto', rotulo: 'Meta mensal', tipo: 'texto', largura: 280 },
                  { campo: 'detalhe', rotulo: 'Onde se mede', tipo: 'texto', largura: 220 },
                ]} />
            )}

            {aba === 'riscos' && (
              <Tabela titulo="Riscos e mitigação" seccao="risco" itens={de('risco')} {...props}
                cols={[
                  { campo: 'nome', rotulo: 'Risco', tipo: 'texto', largura: 280 },
                  { campo: 'nivel', rotulo: 'Impacto', tipo: 'nivel', largura: 110 },
                  { campo: 'marca', rotulo: 'Marca', tipo: 'marca', largura: 110 },
                  { campo: 'detalhe', rotulo: 'Mitigação', tipo: 'longo' },
                ]} />
            )}

            {aba === 'tarefas' && (
              <Tabela titulo="Próximos passos" nota={`${de('tarefa').filter(t => t.estado === 'feito').length} de ${de('tarefa').length} feitos`} seccao="tarefa" itens={de('tarefa')} {...props}
                cols={[
                  { campo: 'estado', rotulo: 'Estado', tipo: 'estado', largura: 130 },
                  { campo: 'nome', rotulo: 'Tarefa', tipo: 'longo' },
                  { campo: 'marca', rotulo: 'Marca', tipo: 'marca', largura: 110 },
                ]} />
            )}

            {aba === 'revisoes' && (
              <>
                <div style={{ ...s.card, padding: 18, marginBottom: 20 }}>
                  <p style={{ ...s.label }}>Nova revisão</p>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    <input type="date" value={revData} onChange={e => setRevData(e.target.value)} style={{ ...s.input, width: 170 }} />
                    <textarea value={revTexto} onChange={e => setRevTexto(e.target.value)} rows={4}
                      placeholder="O que correu bem, o que falhou e o que se ajustou no plano (metas, orçamento, campanhas)…"
                      style={{ ...s.input, flex: 1, minWidth: 260, resize: 'vertical', lineHeight: 1.5 }} />
                    <button disabled={!revTexto.trim()} style={{ ...s.btn, opacity: revTexto.trim() ? 1 : 0.5 }} onClick={async () => {
                      const { error } = await novaRevisao(ano, revData, revTexto.trim());
                      if (error) { await avisar(error.message); return; }
                      setRevTexto(''); carregar(ano);
                    }}>Guardar</button>
                  </div>
                </div>
                <div style={{ display: 'grid', gap: 12 }}>
                  {revisoes.map(r => (
                    <div key={r.id} style={{ ...s.card, padding: 18 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <b style={{ fontSize: 13, color: '#60a5fa' }}>{fmtData(r.data)} · T{Math.floor((Number(r.data.slice(5, 7)) - 1) / 3) + 1}</b>
                        <button onClick={async () => {
                          if (!(await confirmar('Apagar esta revisão?', { ok: 'Apagar', perigo: true }))) return;
                          const { error } = await apagarRevisao(r.id);
                          if (error) await avisar(error.message); else setRevisoes(prev => prev.filter(x => x.id !== r.id));
                        }} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}>✕</button>
                      </div>
                      <p style={{ margin: 0, fontSize: 14, color: '#cbd5e1', whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{r.texto}</p>
                    </div>
                  ))}
                  {!revisoes.length && <p style={{ color: '#64748b', fontSize: 14 }}>Ainda sem revisões. As revisões trimestrais estão previstas para o início de abril, julho, outubro e janeiro.</p>}
                </div>
              </>
            )}

            {aba === 'historico' && (
              <div style={{ ...s.card, padding: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                  <p style={{ margin: 0, fontSize: 13, color: '#94a3b8' }}>
                    Todas as alterações ao plano de {ano} ficam registadas automaticamente: quem, quando e o valor antes e depois. O registo não pode ser editado nem apagado.
                  </p>
                  <select value={histFiltro} onChange={e => setHistFiltro(e.target.value)} style={{ ...s.input, width: 'auto' }}>
                    <option value="">Todas as secções</option>
                    {Object.entries(NOME_SECCAO).map(([k, rot]) => <option key={k} value={k}>{rot}</option>)}
                    <option value="_ano">Resumo do plano</option>
                    <option value="_revisao">Revisões</option>
                  </select>
                </div>
                {histErro && <p style={{ color: '#f87171', fontSize: 13 }}>Não foi possível ler o histórico: {histErro}</p>}
                {historico === null && !histErro && <p style={{ color: '#64748b', fontSize: 14 }}>A carregar…</p>}
                {historico && (() => {
                  const lista = historico.filter(h => !histFiltro
                    || (histFiltro === '_ano' ? h.tabela === 'ano' : histFiltro === '_revisao' ? h.tabela === 'revisao' : h.seccao === histFiltro));
                  if (!lista.length) return <p style={{ color: '#64748b', fontSize: 14 }}>Ainda não há alterações registadas{histFiltro ? ' nesta secção' : ''}.</p>;
                  return (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ ...s.table, minWidth: 760 }}>
                        <thead><tr>
                          <th style={thc}>Quando</th><th style={thc}>Quem</th><th style={thc}>Onde</th>
                          <th style={thc}>Alteração</th><th style={thc}>Antes</th><th style={thc}>Depois</th>
                        </tr></thead>
                        <tbody>
                          {lista.map(h => {
                            const onde = h.tabela === 'ano' ? 'Resumo do plano' : h.tabela === 'revisao' ? 'Revisões' : NOME_SECCAO[h.seccao ?? ''] ?? h.seccao;
                            const cor = h.acao === 'criado' ? '#4ade80' : h.acao === 'apagado' ? '#f87171' : '#60a5fa';
                            return (
                              <tr key={h.id}>
                                <td style={{ ...tdc, whiteSpace: 'nowrap', color: '#94a3b8' }}>{fmtQuando(h.criado_em)}</td>
                                <td style={{ ...tdc, color: '#94a3b8' }}>{h.user_email ?? '—'}</td>
                                <td style={tdc}>{onde}<div style={{ color: '#cbd5e1', fontWeight: 600 }}>{h.nome || '(sem nome)'}</div></td>
                                <td style={{ ...tdc, color: cor, fontWeight: 700 }}>
                                  {h.acao === 'alterado' ? (NOME_CAMPO[h.campo ?? ''] ?? h.campo) : h.acao === 'criado' ? 'Linha criada' : 'Linha apagada'}
                                </td>
                                <td style={{ ...tdc, color: '#94a3b8' }}>{h.acao === 'criado' ? '' : valorLegivel(h.campo, h.antes)}</td>
                                <td style={tdc}>{h.acao === 'alterado' ? valorLegivel(h.campo, h.depois) : ''}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {historico.length >= 500 && <p style={{ color: '#64748b', fontSize: 12 }}>A mostrar as 500 alterações mais recentes.</p>}
                    </div>
                  );
                })()}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
