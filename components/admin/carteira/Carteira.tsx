'use client';

// 💼 Carteira — gestão financeira dentro do separador "Geral" do admin.
// Receitas (loja, subscrições, orçamentos, manuais, vendas de stock), despesas,
// faturação, envios e inventário num só sítio.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from 'recharts';
import { supabase } from '@/lib/supabaseClient';
import { s, eur } from '@/app/admin/loja/_ui';
import {
  carregarTudo, guardarEstado, exportarCsv, paraCents, paraNum, nivelStock, fmtQtd,
  CATEGORIAS_DESPESA, type Linha, type Envio, type Artigo, type Movimento, type FaturaEstado,
} from './dados';
import Inventario from './Inventario';
import ComprasFornecedor from './ComprasFornecedor';
import { apagarEncomendaLoja } from '@/lib/admin/apagar';

type Sub = 'resumo' | 'receitas' | 'despesas' | 'compras' | 'faturacao' | 'envios' | 'inventario';
type Periodo = 'mes' | 'mes_passado' | 'ano' | 'ano_passado' | 'tudo';

const PERIODO_LABEL: Record<Periodo, string> = {
  mes: 'Este mês', mes_passado: 'Mês passado', ano: 'Este ano', ano_passado: 'Ano passado', tudo: 'Desde sempre',
};

const ORIGEM_LABEL: Record<string, [string, string]> = {
  loja: ['🛒 Loja', '#60a5fa'],
  pagamento: ['💳 Plataforma', '#a78bfa'],
  orcamento: ['📋 Orçamento', '#fbbf24'],
  manual: ['✍️ Manual', '#94a3b8'],
  inventario: ['📦 Stock', '#2dd4bf'],
};

const FATURA_LABEL: Record<FaturaEstado, string> = { por_faturar: 'Por faturar', emitida: 'Emitida', sem_fatura: 'Sem fatura' };
const FATURA_COR: Record<FaturaEstado, string> = { por_faturar: '#f59e0b', emitida: '#34d399', sem_fatura: '#94a3b8' };

function intervalo(p: Periodo): [string, string] | null {
  const d = new Date();
  const y = d.getFullYear(), m = d.getMonth();
  const iso = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  switch (p) {
    case 'mes': return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
    case 'mes_passado': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    case 'ano': return [`${y}-01-01`, `${y}-12-31`];
    case 'ano_passado': return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    default: return null;
  }
}

const sub: Record<string, CSSProperties> = {
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 20, borderBottom: '1px solid #1e293b', paddingBottom: 12 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 14, marginBottom: 24 },
  kpi: { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 14, padding: '18px 18px' },
  kpiLabel: { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#8a96aa', margin: 0 },
  kpiValue: { fontSize: 24, fontWeight: 800, margin: '8px 0 2px', color: '#f1f5f9' },
  kpiHint: { fontSize: 11, color: '#64748b', margin: 0 },
};

function TabBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} style={{
      padding: '8px 14px', borderRadius: 8, border: '1px solid ' + (on ? '#1d4ed8' : '#1e293b'),
      background: on ? 'rgba(29,78,216,0.2)' : 'transparent', color: on ? '#93c5fd' : '#94a3b8',
      fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
    }}>{children}</button>
  );
}

function Kpi({ label, valor, hint, cor, onClick }: { label: string; valor: string; hint?: string; cor?: string; onClick?: () => void }) {
  return (
    <div style={{ ...sub.kpi, cursor: onClick ? 'pointer' : 'default' }} onClick={onClick}>
      <p style={sub.kpiLabel}>{label}</p>
      <p style={{ ...sub.kpiValue, color: cor ?? '#f1f5f9' }}>{valor}</p>
      {hint && <p style={sub.kpiHint}>{hint}</p>}
    </div>
  );
}

export default function Carteira() {
  const [aba, setAba] = useState<Sub>('resumo');
  const [periodo, setPeriodo] = useState<Periodo>('ano');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [artigos, setArtigos] = useState<Artigo[]>([]);
  const [movimentos, setMovimentos] = useState<Movimento[]>([]);
  const [faturaFiltroInicial, setFaturaFiltroInicial] = useState<'todas' | FaturaEstado>('todas');
  const [saldoIni, setSaldoIni] = useState<{ cents: number; data: string; notas: string | null } | null>(null);
  const [editSaldo, setEditSaldo] = useState(false);

  const carregarSaldo = useCallback(async () => {
    const { data } = await supabase.from('prod_carteira_config').select('saldo_inicial_cents, saldo_inicial_data, notas').eq('id', 1).maybeSingle();
    setSaldoIni(data ? { cents: data.saldo_inicial_cents, data: data.saldo_inicial_data, notas: data.notas } : null);
  }, []);
  useEffect(() => { carregarSaldo(); }, [carregarSaldo]);

  const recarregar = useCallback(async () => {
    const r = await carregarTudo();
    setLinhas(r.linhas); setEnvios(r.envios); setArtigos(r.artigos); setMovimentos(r.movimentos); setErro(r.erro);
    setLoading(false);
  }, []);
  useEffect(() => { recarregar(); }, [recarregar]);

  const range = intervalo(periodo);
  const noPeriodo = useCallback((d: string) => !range || (d >= range[0] && d <= range[1]), [range]);

  const r = useMemo(() => {
    const per = linhas.filter(l => noPeriodo(l.data));
    const rec = per.filter(l => l.tipo === 'receita');
    const desp = per.filter(l => l.tipo === 'despesa');
    const soma = (xs: Linha[]) => xs.reduce((a, l) => a + l.valorCents, 0);
    const todasRec = linhas.filter(l => l.tipo === 'receita');
    const porFaturar = todasRec.filter(l => l.fatura === 'por_faturar');
    const recebido = soma(rec.filter(l => l.recebido));
    const despPagas = soma(desp.filter(l => l.recebido));
    return {
      recebido, faturado: soma(rec),
      porReceber: soma(todasRec.filter(l => !l.recebido)), porReceberN: todasRec.filter(l => !l.recebido).length,
      despesas: soma(desp), porPagar: soma(linhas.filter(l => l.tipo === 'despesa' && !l.recebido)),
      saldo: recebido - despPagas,
      porFaturar: soma(porFaturar), porFaturarN: porFaturar.length,
      emitidas: rec.filter(l => l.fatura === 'emitida').length, emitidasV: soma(rec.filter(l => l.fatura === 'emitida')),
      semFatura: soma(rec.filter(l => l.fatura === 'sem_fatura')), semFaturaN: rec.filter(l => l.fatura === 'sem_fatura').length,
      despSemFatura: desp.filter(l => l.fatura !== 'emitida').length,
    };
  }, [linhas, noPeriodo]);

  // Dinheiro em caixa: saldo inicial + recebido − despesas pagas desde a data do saldo inicial
  const caixa = useMemo(() => {
    if (!saldoIni) return null;
    const desde = linhas.filter(l => l.recebido && l.data >= saldoIni.data);
    const entrou = desde.filter(l => l.tipo === 'receita').reduce((a, l) => a + l.valorCents, 0);
    const saiu = desde.filter(l => l.tipo === 'despesa').reduce((a, l) => a + l.valorCents, 0);
    return { total: saldoIni.cents + entrou - saiu, entrou, saiu };
  }, [linhas, saldoIni]);

  const enviosPorFazer = envios.filter(e => ['pago', 'confirmado'].includes(e.estado)).length;
  const aRepor = artigos.filter(a => nivelStock(a) === 'repor');
  const aAcabar = artigos.filter(a => nivelStock(a) === 'aviso');
  const stockBaixo = aRepor.length + aAcabar.length;
  const valorStock = artigos.reduce((acc, a) => acc + Math.max(0, Number(a.stock)) * Number(a.custo_unit_cents ?? 0), 0);

  const grafico = useMemo(() => {
    const meses: { mes: string; key: string; Receitas: number; Despesas: number }[] = [];
    const d = new Date();
    for (let i = 11; i >= 0; i--) {
      const dt = new Date(d.getFullYear(), d.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      meses.push({ key, mes: dt.toLocaleDateString('pt-PT', { month: 'short' }).replace('.', ''), Receitas: 0, Despesas: 0 });
    }
    const idx = new Map(meses.map((m, i) => [m.key, i]));
    for (const l of linhas) {
      const i = idx.get(l.data.slice(0, 7));
      if (i == null) continue;
      if (l.tipo === 'receita') meses[i].Receitas += l.valorCents / 100; else meses[i].Despesas += l.valorCents / 100;
    }
    return meses;
  }, [linhas]);

  const irFaturacao = (f: 'todas' | FaturaEstado) => { setFaturaFiltroInicial(f); setAba('faturacao'); };

  return (
    <div style={{ marginTop: 40 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>💼 Carteira</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#8a96aa' }}>Encomendas, envios, dinheiro recebido e por receber, faturação, despesas, compras a fornecedores e inventário.</p>
        </div>
        <select value={periodo} onChange={e => setPeriodo(e.target.value as Periodo)} style={{ ...s.input, width: 'auto', padding: '8px 12px' }}>
          {(Object.keys(PERIODO_LABEL) as Periodo[]).map(p => <option key={p} value={p}>{PERIODO_LABEL[p]}</option>)}
        </select>
      </div>

      <div style={sub.tabs}>
        <TabBtn on={aba === 'resumo'} onClick={() => setAba('resumo')}>📊 Resumo</TabBtn>
        <TabBtn on={aba === 'receitas'} onClick={() => setAba('receitas')}>💶 Receitas</TabBtn>
        <TabBtn on={aba === 'despesas'} onClick={() => setAba('despesas')}>🧾 Despesas</TabBtn>
        <TabBtn on={aba === 'compras'} onClick={() => setAba('compras')}>🚚 Compras a fornecedores</TabBtn>
        <TabBtn on={aba === 'faturacao'} onClick={() => irFaturacao('todas')}>📄 Faturação</TabBtn>
        <TabBtn on={aba === 'envios'} onClick={() => setAba('envios')}>📦 Envios {enviosPorFazer > 0 && <span style={{ marginLeft: 6, background: '#f59e0b', color: '#000', borderRadius: 20, padding: '1px 7px', fontSize: 10 }}>{enviosPorFazer}</span>}</TabBtn>
        <TabBtn on={aba === 'inventario'} onClick={() => setAba('inventario')}>🧵 Inventário {stockBaixo > 0 && <span style={{ marginLeft: 6, background: aRepor.length ? '#f87171' : '#fbbf24', color: '#000', borderRadius: 20, padding: '1px 7px', fontSize: 10 }}>{stockBaixo}</span>}</TabBtn>
      </div>

      {stockBaixo > 0 && aba !== 'inventario' && (
        <div onClick={() => setAba('inventario')} style={{ ...s.card, padding: '12px 16px', marginBottom: 16, cursor: 'pointer', borderColor: aRepor.length ? 'rgba(248,113,113,0.5)' : 'rgba(251,191,36,0.5)', background: aRepor.length ? 'rgba(248,113,113,0.08)' : 'rgba(251,191,36,0.08)' }}>
          <b style={{ color: aRepor.length ? '#f87171' : '#fbbf24' }}>⚠️ Stock a precisar de reposição</b>
          <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 4, lineHeight: 1.6 }}>
            {aRepor.map(a => <span key={a.id} style={{ marginRight: 14 }}>🔴 {a.nome}{a.cor ? ` ${a.cor}` : ''}: <b>{fmtQtd(a.stock)} {a.unidade}</b> (mín. {fmtQtd(a.stock_minimo)})</span>)}
            {aAcabar.map(a => <span key={a.id} style={{ marginRight: 14 }}>🟡 {a.nome}{a.cor ? ` ${a.cor}` : ''}: {fmtQtd(a.stock)} {a.unidade}</span>)}
          </div>
        </div>
      )}

      {erro && <p style={{ color: '#f87171', fontSize: 13 }}>Erro a carregar: {erro}</p>}
      {loading ? <p style={{ color: '#8a96aa' }}>A carregar…</p> : (
        <>
          {aba === 'resumo' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
                <button style={s.btnGhost} onClick={() => setEditSaldo(v => !v)}>💰 {saldoIni ? 'Alterar saldo inicial' : 'Iniciar carteira com saldo inicial'}</button>
              </div>
              {editSaldo && <FormSaldoInicial atual={saldoIni} onDone={() => { setEditSaldo(false); carregarSaldo(); }} />}
              <div style={sub.grid}>
                <Kpi label="💰 Dinheiro em caixa" valor={caixa ? eur(caixa.total) : '—'}
                  hint={caixa && saldoIni ? `inicial ${eur(saldoIni.cents)} (${new Date(saldoIni.data).toLocaleDateString('pt-PT')}) + ${eur(caixa.entrou)} − ${eur(caixa.saiu)}` : 'define o saldo inicial'}
                  cor={caixa ? (caixa.total >= 0 ? '#34d399' : '#f87171') : '#fbbf24'} onClick={() => setEditSaldo(true)} />
                <Kpi label="Recebido" valor={eur(r.recebido)} hint={PERIODO_LABEL[periodo]} cor="#34d399" onClick={() => setAba('receitas')} />
                <Kpi label="Por receber" valor={eur(r.porReceber)} hint={`${r.porReceberN} em aberto (total)`} cor={r.porReceber > 0 ? '#fbbf24' : undefined} onClick={() => setAba('receitas')} />
                <Kpi label="Despesas" valor={eur(r.despesas)} hint={r.porPagar > 0 ? `${eur(r.porPagar)} por pagar` : PERIODO_LABEL[periodo]} cor="#f87171" onClick={() => setAba('despesas')} />
                <Kpi label="Saldo" valor={eur(r.saldo)} hint="recebido − despesas pagas" cor={r.saldo >= 0 ? '#34d399' : '#f87171'} />
                <Kpi label="Por faturar" valor={String(r.porFaturarN)} hint={eur(r.porFaturar) + ' (total)'} cor={r.porFaturarN > 0 ? '#f59e0b' : undefined} onClick={() => irFaturacao('por_faturar')} />
                <Kpi label="Faturas emitidas" valor={String(r.emitidas)} hint={eur(r.emitidasV)} onClick={() => irFaturacao('emitida')} />
                <Kpi label="Sem fatura (cliente)" valor={String(r.semFaturaN)} hint={eur(r.semFatura)} onClick={() => irFaturacao('sem_fatura')} />
                <Kpi label="Envios por fazer" valor={String(enviosPorFazer)} hint={`${envios.length} envios no total`} cor={enviosPorFazer > 0 ? '#f59e0b' : undefined} onClick={() => setAba('envios')} />
                <Kpi label="Valor em stock" valor={eur(Math.round(valorStock))} hint={`${artigos.length} artigos · ${aRepor.length} a repor · ${aAcabar.length} a acabar`} cor={aRepor.length ? '#f87171' : aAcabar.length ? '#fbbf24' : undefined} onClick={() => setAba('inventario')} />
              </div>
              <div style={{ ...s.card, height: 300 }}>
                <p style={{ ...sub.kpiLabel, marginBottom: 12 }}>Últimos 12 meses</p>
                <ResponsiveContainer width="100%" height="88%">
                  <BarChart data={grafico}>
                    <CartesianGrid stroke="#1e293b" vertical={false} />
                    <XAxis dataKey="mes" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} tickFormatter={v => `${v}€`} />
                    <Tooltip contentStyle={{ background: '#0a1120', border: '1px solid #1e293b', borderRadius: 8 }} formatter={(v: any) => `${Number(v).toFixed(2)} €`} />
                    <Legend />
                    <Bar dataKey="Receitas" fill="#34d399" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Despesas" fill="#f87171" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}

          {aba === 'receitas' && <TabelaLinhas modo="receita" linhas={linhas.filter(l => l.tipo === 'receita' && noPeriodo(l.data))} artigos={artigos} onChange={recarregar} />}
          {aba === 'despesas' && <TabelaLinhas modo="despesa" linhas={linhas.filter(l => l.tipo === 'despesa' && noPeriodo(l.data))} artigos={artigos} onChange={recarregar} />}
          {aba === 'faturacao' && <TabelaLinhas key={faturaFiltroInicial} modo="faturacao" faturaInicial={faturaFiltroInicial} linhas={linhas.filter(l => l.tipo === 'receita' && (l.fatura === 'por_faturar' || noPeriodo(l.data)))} artigos={artigos} onChange={recarregar} />}
          {aba === 'envios' && <Envios envios={envios.filter(e => !['enviado', 'entregue'].includes(e.estado) || noPeriodo(e.created_at.slice(0, 10)))} onChange={recarregar} />}
          {aba === 'compras' && <ComprasFornecedor artigos={artigos} onChange={recarregar} />}
          {aba === 'inventario' && <Inventario artigos={artigos} movimentos={movimentos} onChange={recarregar} />}
        </>
      )}
    </div>
  );
}

// ─── Tabela de receitas / despesas / faturação ──────────────────────────────

function TabelaLinhas({ modo, linhas, artigos, onChange, faturaInicial = 'todas' }: {
  modo: 'receita' | 'despesa' | 'faturacao'; linhas: Linha[]; artigos: Artigo[]; onChange: () => void; faturaInicial?: 'todas' | FaturaEstado;
}) {
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState<'todos' | 'pendente' | 'feito'>('todos');
  const [fatura, setFatura] = useState<'todas' | FaturaEstado>(faturaInicial);
  const [origem, setOrigem] = useState('todas');
  const [novo, setNovo] = useState(false);
  const [aGuardar, setAGuardar] = useState<string | null>(null);
  const [numeros, setNumeros] = useState<Record<string, string>>({});

  const desp = modo === 'despesa';
  const lblFeito = desp ? 'Pago' : 'Recebido';

  const vis = linhas.filter(l => {
    if (estado === 'pendente' && l.recebido) return false;
    if (estado === 'feito' && !l.recebido) return false;
    if (fatura !== 'todas' && l.fatura !== fatura) return false;
    if (origem !== 'todas' && l.origem !== origem) return false;
    if (texto) {
      const t = texto.toLowerCase();
      if (![l.entidade, l.descricao, l.categoria, l.nif, l.faturaNumero].some(v => v?.toLowerCase().includes(t))) return false;
    }
    return true;
  });
  const total = vis.reduce((a, l) => a + l.valorCents, 0);
  const totalFeito = vis.filter(l => l.recebido).reduce((a, l) => a + l.valorCents, 0);

  async function mudar(l: Linha, patch: Parameters<typeof guardarEstado>[1]) {
    setAGuardar(l.key);
    const { error } = await guardarEstado(l, patch) as any;
    setAGuardar(null);
    if (error) alert('Erro: ' + error.message); else onChange();
  }

  async function apagar(l: Linha) {
    // Encomenda (loja ou parceiro): apaga a encomenda inteira
    if (l.origem === 'loja') {
      const numero = Number(l.descricao.match(/#(\d+)/)?.[1] ?? 0);
      if (await apagarEncomendaLoja({ id: l.origemId, numero, revendedor_id: l.categoria === 'parceiros' ? 'x' : null })) onChange();
      return;
    }
    if (l.origem === 'pagamento') {
      if (!confirm(`Apagar o pagamento "${l.descricao}" (${eur(l.valorCents)}) de ${l.entidade}?\n\nSó o registo do pagamento é apagado — o plano ou os downloads do utilizador não mudam. Não dá para desfazer.`)) return;
      await supabase.from('prod_carteira').delete().eq('origem', 'pagamento').eq('origem_id', l.origemId);
      const { error } = await supabase.from('prod_pagamentos').delete().eq('id', l.origemId);
      if (error) alert('Erro: ' + error.message); else onChange();
      return;
    }
    if (l.origem === 'orcamento') { alert('Os orçamentos apagam-se na área de pedidos de orçamento.'); return; }
    if (!confirm(`Apagar "${l.descricao}" (${eur(l.valorCents)})? ${l.origem === 'inventario' ? 'O stock é recalculado. ' : ''}Não dá para desfazer.`)) return;
    const tabela = l.origem === 'inventario' ? 'prod_inv_movimentos' : 'prod_carteira';
    const { error } = await supabase.from(tabela).delete().eq('id', l.origemId);
    if (error) alert('Erro: ' + error.message); else onChange();
  }

  function csv() {
    exportarCsv(`carteira-${modo}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Data', 'Origem', 'Entidade', 'NIF', 'Descrição', 'Categoria', 'Valor (€)', lblFeito, 'Fatura', 'Nº fatura', 'Notas'],
      vis.map(l => [l.data, ORIGEM_LABEL[l.origem]?.[0].replace(/^\S+\s/, '') ?? l.origem, l.entidade, l.nif, l.descricao, l.categoria,
        (l.valorCents / 100).toFixed(2).replace('.', ','), l.recebido ? 'sim' : 'não', FATURA_LABEL[l.fatura], l.faturaNumero, l.notas]));
  }

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <input placeholder="Procurar cliente, NIF, descrição, nº fatura…" value={texto} onChange={e => setTexto(e.target.value)} style={{ ...s.input, width: 280, padding: '8px 12px' }} />
        <select value={estado} onChange={e => setEstado(e.target.value as any)} style={{ ...s.input, width: 'auto', padding: '8px 12px' }}>
          <option value="todos">{lblFeito}: todos</option>
          <option value="pendente">{desp ? 'Por pagar' : 'Por receber'}</option>
          <option value="feito">{lblFeito}</option>
        </select>
        <select value={fatura} onChange={e => setFatura(e.target.value as any)} style={{ ...s.input, width: 'auto', padding: '8px 12px' }}>
          <option value="todas">Fatura: todas</option>
          <option value="por_faturar">{desp ? 'Falta pedir fatura' : 'Por faturar'}</option>
          <option value="emitida">{desp ? 'Com fatura' : 'Emitida'}</option>
          <option value="sem_fatura">Sem fatura</option>
        </select>
        {!desp && (
          <select value={origem} onChange={e => setOrigem(e.target.value)} style={{ ...s.input, width: 'auto', padding: '8px 12px' }}>
            <option value="todas">Origem: todas</option>
            {['loja', 'pagamento', 'orcamento', 'inventario', 'manual'].map(o => <option key={o} value={o}>{ORIGEM_LABEL[o][0]}</option>)}
          </select>
        )}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button style={s.btnGhost} onClick={csv}>⬇ CSV</button>
          {modo !== 'faturacao' && <button style={s.btn} onClick={() => setNovo(v => !v)}>{novo ? 'Fechar' : desp ? '+ Nova despesa' : '+ Nova receita'}</button>}
        </div>
      </div>

      {novo && <NovoLancamento tipo={desp ? 'despesa' : 'receita'} artigos={artigos} onDone={() => { setNovo(false); onChange(); }} />}

      <div style={{ display: 'flex', gap: 18, fontSize: 13, color: '#94a3b8', marginBottom: 10 }}>
        <span>{vis.length} linhas</span>
        <span>Total: <b style={{ color: '#f1f5f9' }}>{eur(total)}</b></span>
        <span>{lblFeito}: <b style={{ color: '#34d399' }}>{eur(totalFeito)}</b></span>
        <span>{desp ? 'Por pagar' : 'Por receber'}: <b style={{ color: '#fbbf24' }}>{eur(total - totalFeito)}</b></span>
      </div>

      {vis.length === 0 ? <div style={{ ...s.card, textAlign: 'center', color: '#8a96aa' }}>Nada para mostrar com estes filtros.</div> : (
        <div style={{ ...s.tableWrap, overflowX: 'auto' }}>
          <table style={s.table}>
            <thead style={s.thead}>
              <tr>{['Data', desp ? 'Fornecedor' : 'Cliente', 'Descrição', 'Valor', lblFeito, 'Fatura', ''].map(h => <th key={h} style={s.th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {vis.map(l => {
                const [olbl, ocor] = ORIGEM_LABEL[l.origem];
                const ocupado = aGuardar === l.key;
                return (
                  <tr key={l.key} style={{ opacity: ocupado ? 0.5 : 1 }}>
                    <td style={{ ...s.td, fontSize: 12, color: '#8a96aa', whiteSpace: 'nowrap' }}>{new Date(l.data).toLocaleDateString('pt-PT')}</td>
                    <td style={s.td}>
                      <div style={{ fontWeight: 600, color: '#f1f5f9' }}>{l.entidade}</div>
                      {l.nif && <div style={{ fontSize: 11, color: '#8a96aa' }}>NIF {l.nif}</div>}
                    </td>
                    <td style={s.td}>
                      <div>{l.link ? <Link href={l.link} style={{ color: '#cbd5e1' }}>{l.descricao}</Link> : l.descricao}</div>
                      <div style={{ fontSize: 11, marginTop: 2 }}>
                        <span style={{ color: ocor }}>{olbl}</span>
                        <span style={{ color: '#64748b' }}> · {l.categoria}{l.estadoOrigem ? ` · ${l.estadoOrigem}` : ''}</span>
                      </div>
                      {l.notas && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{l.notas}</div>}
                    </td>
                    <td style={{ ...s.td, fontWeight: 700, color: desp ? '#fca5a5' : '#86efac', whiteSpace: 'nowrap' }}>{eur(l.valorCents)}</td>
                    <td style={s.td}>
                      <button disabled={ocupado} onClick={() => mudar(l, { recebido: !l.recebido })} style={{
                        ...s.badge(l.recebido ? 'rgba(52,211,153,0.18)' : 'rgba(251,191,36,0.18)', l.recebido ? '#34d399' : '#fbbf24'),
                        border: 'none', cursor: 'pointer',
                      }}>{l.recebido ? `✓ ${lblFeito}` : desp ? 'Por pagar' : 'Por receber'}</button>
                    </td>
                    <td style={s.td}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <select value={l.fatura} disabled={ocupado} onChange={e => mudar(l, { fatura: e.target.value as FaturaEstado })}
                          style={{ ...s.input, width: 128, padding: '5px 8px', fontSize: 12, color: FATURA_COR[l.fatura] }}>
                          <option value="por_faturar">{desp ? 'Pedir fatura' : 'Por faturar'}</option>
                          <option value="emitida">{desp ? 'Com fatura' : 'Emitida'}</option>
                          <option value="sem_fatura">Sem fatura</option>
                        </select>
                        {l.fatura === 'emitida' && (
                          <input placeholder="Nº" value={numeros[l.key] ?? l.faturaNumero ?? ''}
                            onChange={e => setNumeros(n => ({ ...n, [l.key]: e.target.value }))}
                            onBlur={e => { const v = e.target.value.trim() || null; if (v !== l.faturaNumero) mudar(l, { faturaNumero: v }); }}
                            style={{ ...s.input, width: 96, padding: '5px 8px', fontSize: 12 }} />
                        )}
                      </div>
                    </td>
                    <td style={s.td}>
                      {l.origem !== 'orcamento' && (
                        <button onClick={() => apagar(l)} title={l.origem === 'loja' ? 'Apagar a encomenda' : 'Apagar'}
                          style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: 14 }}>🗑</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {modo === 'faturacao' && (
        <p style={{ fontSize: 12, color: '#64748b', marginTop: 10 }}>
          Emite as faturas no <a href="https://app.fiz.co" target="_blank" rel="noreferrer" style={{ color: '#60a5fa' }}>FIZ</a> e marca aqui como “Emitida” com o número. “Sem fatura” = o cliente não quis fatura. As que estão “Por faturar” aparecem sempre, seja qual for o período.
        </p>
      )}
    </>
  );
}

// ─── Novo lançamento manual (receita ou despesa; despesa pode ir para stock) ─

function NovoLancamento({ tipo, artigos, onDone }: { tipo: 'receita' | 'despesa'; artigos: Artigo[]; onDone: () => void }) {
  const desp = tipo === 'despesa';
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [entidade, setEntidade] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState(desp ? 'filamento' : 'venda direta');
  const [valor, setValor] = useState('');
  const [feito, setFeito] = useState(true);
  const [fatura, setFatura] = useState<FaturaEstado>(desp ? 'emitida' : 'por_faturar');
  const [faturaNumero, setFaturaNumero] = useState('');
  const [notas, setNotas] = useState('');
  const [paraStock, setParaStock] = useState(false);
  const [artigoId, setArtigoId] = useState('');
  const [qtd, setQtd] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const artigo = artigos.find(a => a.id === artigoId);

  async function guardar() {
    const cents = paraCents(valor);
    if (cents == null) { setMsg('Indica o valor.'); return; }
    setBusy(true); setMsg('');
    let error: any;
    if (desp && paraStock) {
      const q = paraNum(qtd);
      if (!artigoId || !q) { setMsg('Escolhe o artigo e a quantidade.'); setBusy(false); return; }
      ({ error } = await supabase.from('prod_inv_movimentos').insert({
        artigo_id: artigoId, data, tipo: 'compra', quantidade: q, valor_cents: cents, entidade: entidade || null,
        pago: feito, pago_em: feito ? data : null, fatura_estado: fatura, fatura_numero: faturaNumero || null, notas: notas || descricao || null,
      }));
    } else {
      if (!descricao) { setMsg('Indica a descrição.'); setBusy(false); return; }
      ({ error } = await supabase.from('prod_carteira').insert({
        origem: 'manual', tipo, data, entidade: entidade || null, descricao, categoria, valor_cents: cents,
        recebido: feito, recebido_em: feito ? data : null, fatura_estado: fatura, fatura_numero: faturaNumero || null, notas: notas || null,
      }));
    }
    setBusy(false);
    if (error) setMsg('Erro: ' + error.message); else onDone();
  }

  const campo = (label: string, el: React.ReactNode, w = 170) => <div style={{ width: w }}><label style={s.label}>{label}</label>{el}</div>;

  return (
    <div style={{ ...s.card, marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
      {desp && (
        <label style={{ width: '100%', display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: '#cbd5e1', cursor: 'pointer' }}>
          <input type="checkbox" checked={paraStock} onChange={e => setParaStock(e.target.checked)} />
          É material para stock (entra no inventário — filamento, tinta, material…)
        </label>
      )}
      {campo('Data', <input type="date" value={data} onChange={e => setData(e.target.value)} style={s.input} />, 150)}
      {campo(desp ? 'Fornecedor' : 'Cliente', <input value={entidade} onChange={e => setEntidade(e.target.value)} style={s.input} placeholder={desp ? 'ex.: Bambu Lab' : 'ex.: Loja Rafa'} />, 190)}
      {desp && paraStock ? (
        <>
          {campo('Artigo', (
            <select value={artigoId} onChange={e => setArtigoId(e.target.value)} style={s.input}>
              <option value="">— escolher —</option>
              {artigos.filter(a => a.ativo).map(a => <option key={a.id} value={a.id}>{a.nome}{a.cor ? ` · ${a.cor}` : ''}</option>)}
            </select>
          ), 240)}
          {campo(`Quantidade${artigo ? ` (${artigo.unidade})` : ''}`, <input value={qtd} onChange={e => setQtd(e.target.value)} inputMode="decimal" style={s.input} />, 130)}
          {artigos.length === 0 && <p style={{ width: '100%', fontSize: 12, color: '#fbbf24', margin: 0 }}>Ainda não há artigos — cria-os primeiro no separador 🧵 Inventário.</p>}
        </>
      ) : (
        <>
          {campo('Descrição', <input value={descricao} onChange={e => setDescricao(e.target.value)} style={s.input} placeholder={desp ? 'ex.: Bicos 0.4 mm' : 'ex.: Consignação — 4 peças vendidas'} />, 280)}
          {campo('Categoria', desp ? (
            <select value={categoria} onChange={e => setCategoria(e.target.value)} style={s.input}>
              {CATEGORIAS_DESPESA.map(c => <option key={c}>{c}</option>)}
            </select>
          ) : <input value={categoria} onChange={e => setCategoria(e.target.value)} style={s.input} />, 160)}
        </>
      )}
      {campo('Valor total (€)', <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" style={s.input} placeholder="0,00" />, 120)}
      {campo('Fatura', (
        <select value={fatura} onChange={e => setFatura(e.target.value as FaturaEstado)} style={s.input}>
          <option value="por_faturar">{desp ? 'Falta pedir' : 'Por faturar'}</option>
          <option value="emitida">{desp ? 'Tenho fatura' : 'Emitida'}</option>
          <option value="sem_fatura">Sem fatura</option>
        </select>
      ), 150)}
      {fatura === 'emitida' && campo('Nº fatura', <input value={faturaNumero} onChange={e => setFaturaNumero(e.target.value)} style={s.input} />, 130)}
      {campo('Notas', <input value={notas} onChange={e => setNotas(e.target.value)} style={s.input} />, 220)}
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: '#cbd5e1', paddingBottom: 10 }}>
        <input type="checkbox" checked={feito} onChange={e => setFeito(e.target.checked)} /> {desp ? 'Já paguei' : 'Já recebi'}
      </label>
      <button style={s.btn} onClick={guardar} disabled={busy}>{busy ? '…' : 'Guardar'}</button>
      {msg && <p style={{ width: '100%', margin: 0, fontSize: 12, color: '#f87171' }}>{msg}</p>}
    </div>
  );
}

// ─── Envios ─────────────────────────────────────────────────────────────────

function Envios({ envios, onChange }: { envios: Envio[]; onChange: () => void }) {
  const [filtro, setFiltro] = useState<'por_enviar' | 'enviados' | 'todos'>('por_enviar');
  const [edit, setEdit] = useState<Record<string, Partial<Envio>>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const vis = envios.filter(e =>
    filtro === 'todos' ? true :
    filtro === 'enviados' ? ['enviado', 'entregue'].includes(e.estado) :
    !['enviado', 'entregue'].includes(e.estado));

  async function guardar(e: Envio, estado?: string) {
    setBusy(e.id);
    const ed = edit[e.id] ?? {};
    const upd: any = {
      transportadora: ed.transportadora ?? e.transportadora, codigo_rastreio: ed.codigo_rastreio ?? e.codigo_rastreio,
      url_rastreio: ed.url_rastreio ?? e.url_rastreio,
    };
    if (estado) upd.estado = estado;
    const { error } = await supabase.from('prod_loja_encomendas').update(upd).eq('id', e.id);
    setBusy(null);
    if (error) alert('Erro: ' + error.message); else { setEdit(x => { const n = { ...x }; delete n[e.id]; return n; }); onChange(); }
  }

  const setCampo = (id: string, k: keyof Envio, v: string) => setEdit(x => ({ ...x, [id]: { ...x[id], [k]: v } }));
  const corEstado = (st: string) => ['enviado', 'entregue'].includes(st) ? '#a78bfa' : ['pago', 'confirmado'].includes(st) ? '#f59e0b' : '#94a3b8';

  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, alignItems: 'center' }}>
        <select value={filtro} onChange={e => setFiltro(e.target.value as any)} style={{ ...s.input, width: 'auto', padding: '8px 12px' }}>
          <option value="por_enviar">Por enviar</option>
          <option value="enviados">Enviados / entregues</option>
          <option value="todos">Todos</option>
        </select>
        <span style={{ fontSize: 12, color: '#64748b' }}>Só encomendas da loja com envio (as de entrega em mãos não aparecem). Encomendas por pagar ficam em cinzento.</span>
      </div>
      {vis.length === 0 ? <div style={{ ...s.card, textAlign: 'center', color: '#8a96aa' }}>Sem envios aqui. ✅</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {vis.map(e => {
            const ed = edit[e.id] ?? {};
            return (
              <div key={e.id} style={{ ...s.card, padding: 16, opacity: busy === e.id ? 0.5 : 1 }}>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
                  <b>#{e.numero}</b>
                  <span style={{ color: '#cbd5e1' }}>{e.cliente}</span>
                  <span style={{ fontSize: 12, color: '#8a96aa' }}>{e.morada}</span>
                  <span style={{ ...s.badge('rgba(148,163,184,0.12)', corEstado(e.estado)), marginLeft: 'auto' }}>{e.estado}</span>
                  <span style={{ fontWeight: 700 }}>{eur(e.total_cents)}</span>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input placeholder="Transportadora (CTT…)" value={ed.transportadora ?? e.transportadora ?? ''} onChange={x => setCampo(e.id, 'transportadora', x.target.value)} style={{ ...s.input, width: 170, padding: '7px 10px', fontSize: 13 }} />
                  <input placeholder="Código de rastreio" value={ed.codigo_rastreio ?? e.codigo_rastreio ?? ''} onChange={x => setCampo(e.id, 'codigo_rastreio', x.target.value)} style={{ ...s.input, width: 190, padding: '7px 10px', fontSize: 13 }} />
                  <input placeholder="Link de rastreio" value={ed.url_rastreio ?? e.url_rastreio ?? ''} onChange={x => setCampo(e.id, 'url_rastreio', x.target.value)} style={{ ...s.input, width: 230, padding: '7px 10px', fontSize: 13 }} />
                  {Object.keys(ed).length > 0 && <button style={s.btnGhost} onClick={() => guardar(e)}>Guardar</button>}
                  {!['enviado', 'entregue'].includes(e.estado) && <button style={s.btn} onClick={() => guardar(e, 'enviado')}>📦 Marcar enviado</button>}
                  {e.estado === 'enviado' && <button style={{ ...s.btn, background: '#14532d', color: '#86efac' }} onClick={() => guardar(e, 'entregue')}>✓ Entregue</button>}
                  {e.url_rastreio && <a href={e.url_rastreio} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: '#60a5fa' }}>seguir →</a>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}



// ─── Saldo inicial da carteira ──────────────────────────────────────────────
function FormSaldoInicial({ atual, onDone }: { atual: { cents: number; data: string; notas: string | null } | null; onDone: () => void }) {
  const [valor, setValor] = useState(atual ? (atual.cents / 100).toFixed(2) : '');
  const [data, setData] = useState(atual?.data ?? new Date().toISOString().slice(0, 10));
  const [notas, setNotas] = useState(atual?.notas ?? '');
  const [msg, setMsg] = useState('');
  async function guardar() {
    const v = Number(valor.replace(',', '.'));
    if (!Number.isFinite(v)) { setMsg('Valor inválido.'); return; }
    const { error } = await supabase.from('prod_carteira_config').upsert({
      id: 1, saldo_inicial_cents: Math.round(v * 100), saldo_inicial_data: data, notas: notas.trim() || null, updated_at: new Date().toISOString(),
    });
    if (error) setMsg('Erro: ' + error.message); else onDone();
  }
  return (
    <div style={{ ...s.card, padding: 18, marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
      <div style={{ width: '100%', fontSize: 13, color: '#cbd5e1' }}>
        Dinheiro que tinhas (banco + caixa) na data indicada. A partir daí, o <b>dinheiro em caixa</b> soma o que recebes e tira o que pagas.
        Não conta como receita nem aparece nas vendas.
      </div>
      <div style={{ width: 150 }}><label style={s.label}>Saldo inicial (€)</label><input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" style={s.input} placeholder="ex.: 500" /></div>
      <div style={{ width: 170 }}><label style={s.label}>A partir de</label><input type="date" value={data} onChange={e => setData(e.target.value)} style={s.input} /></div>
      <div style={{ width: 260 }}><label style={s.label}>Notas</label><input value={notas} onChange={e => setNotas(e.target.value)} style={s.input} placeholder="ex.: conta CGD + caixa" /></div>
      <button style={s.btn} onClick={guardar}>Guardar</button>
      {msg && <p style={{ width: '100%', margin: 0, fontSize: 12, color: '#f87171' }}>{msg}</p>}
    </div>
  );
}
