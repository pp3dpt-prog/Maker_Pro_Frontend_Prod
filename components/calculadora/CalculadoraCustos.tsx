'use client';

// Calculadora de custos de impressão 3D (FDM) para makers e admin.
// Perfis guardados em prod_calc_perfis (material / impressora / geral), um conjunto por utilizador (RLS).
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { supabase } from '@/lib/supabaseClient';
import {
  calcular, MATERIAIS, ENTRADA_INICIAL, CAMPOS_GERAL, CAMPOS_IMPRESSORA,
  type EntradaCalc, type FilamentoUsado, type ParteCusto,
} from '@/lib/calculadoraCustos';
import { type Estimativa } from '@/lib/estimativaImpressao';
import EstimativaLote from './EstimativaLote';

type TipoPerfil = 'material' | 'impressora' | 'geral';
type Perfil = { id: string; tipo: TipoPerfil; nome: string; material: string | null; dados: Record<string, number> };

const eur = (v: number) => v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });

const st = {
  grid: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 360px', gap: 20, alignItems: 'start' } as CSSProperties,
  card: { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 14, padding: 20, marginBottom: 16 } as CSSProperties,
  h2: { margin: '0 0 4px', fontSize: 16, fontWeight: 800, color: '#f1f5f9' } as CSSProperties,
  sub: { margin: '0 0 14px', fontSize: 13, color: '#8a96aa' } as CSSProperties,
  fields: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: '12px 14px' } as CSSProperties,
  label: { display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 700, color: '#cbd5e1' } as CSSProperties,
  hint: { fontSize: 11, fontWeight: 500, color: '#8a96aa' } as CSSProperties,
  input: { width: '100%', background: '#0a1120', border: '1px solid #1e293b', borderRadius: 8, padding: '10px 12px', color: '#f1f5f9', fontSize: 15, fontFamily: 'inherit', boxSizing: 'border-box', minHeight: 42 } as CSSProperties,
  btn: { padding: '10px 16px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', minHeight: 40 } as CSSProperties,
  ghost: { padding: '10px 14px', background: 'transparent', color: '#94a3b8', border: '1px solid #1e293b', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', minHeight: 40 } as CSSProperties,
  danger: { padding: '10px 14px', background: 'transparent', color: '#f87171', border: '1px solid rgba(248,113,113,0.3)', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', minHeight: 40 } as CSSProperties,
  add: { marginTop: 10, padding: '9px 14px', background: 'transparent', color: '#60a5fa', border: '1px dashed #1e40af', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' } as CSSProperties,
  x: { minHeight: 42, width: 42, background: 'transparent', color: '#8a96aa', border: '1px solid #1e293b', borderRadius: 8, cursor: 'pointer', fontSize: 18 } as CSSProperties,
  td: { padding: '7px 0', borderBottom: '1px solid #1e293b', fontSize: 14, color: '#cbd5e1' } as CSSProperties,
  tdR: { padding: '7px 0', borderBottom: '1px solid #1e293b', fontSize: 14, color: '#f1f5f9', textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as CSSProperties,
};

const PARTES: [ParteCusto, string, string][] = [
  ['material', 'Filamento', '#3b82f6'], ['energia', 'Energia', '#fbbf24'], ['maquina', 'Máquina e manutenção', '#a78bfa'],
  ['falhas', 'Falhas', '#f87171'], ['maoObra', 'Mão de obra', '#34d399'], ['componentes', 'Componentes', '#fb923c'],
  ['consumiveis', 'Consumíveis', '#facc15'], ['embalagem', 'Embalagem', '#94a3b8'], ['licenca', 'Licença do modelo', '#60a5fa'],
  ['modelacao', 'Modelação', '#c084fc'],
];

function Campo({ label, hint, value, onChange, step = 'any', min = 0 }: { label: string; hint?: string; value: number; onChange: (v: number) => void; step?: string; min?: number }) {
  return (
    <label style={st.label}>
      <span>{label}{hint && <><br /><span style={st.hint}>{hint}</span></>}</span>
      <input type="number" inputMode="decimal" step={step} min={min} style={st.input}
        value={Number.isFinite(value) ? value : ''} onChange={e => onChange(e.target.value === '' ? 0 : Number(e.target.value))} />
    </label>
  );
}

function Seccao({ titulo, sub, children, extra }: { titulo: string; sub?: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <section style={st.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div><h2 style={st.h2}>{titulo}</h2>{sub && <p style={st.sub}>{sub}</p>}</div>
        {extra}
      </div>
      {children}
    </section>
  );
}

export default function CalculadoraCustos({ modo = 'maker' }: { modo?: 'maker' | 'admin' }) {
  const [e, setE] = useState<EntradaCalc>(ENTRADA_INICIAL);
  const [nomePeca, setNomePeca] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);   // "Estimar vários ficheiros" só para o admin
  const [perfis, setPerfis] = useState<Perfil[]>([]);
  const [selImp, setSelImp] = useState('');
  const [selGeral, setSelGeral] = useState('');
  const [msg, setMsg] = useState('');
  const [novoMat, setNovoMat] = useState({ nome: '', material: 'PLA', precoBobine: 20, pesoBobine: 1000 });

  const set = <K extends keyof EntradaCalc>(k: K, v: EntradaCalc[K]) => setE(p => ({ ...p, [k]: v }));
  const r = useMemo(() => calcular(e), [e]);

  const carregar = useCallback(async (uid: string) => {
    const { data, error } = await supabase.from('prod_calc_perfis')
      .select('id, tipo, nome, material, dados').eq('user_id', uid).order('nome');
    if (error) { setMsg('Não foi possível carregar os perfis.'); return; }
    setPerfis((data ?? []) as Perfil[]);
  }, []);

  // vindo do customizador: /makers/calculadora?nome=…&g=7.2,1.1&min=25&purga=1.5
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const gs = (q.get('g') || '').split(',').map(Number).filter((v) => isFinite(v) && v > 0);
    if (!gs.length) return;
    setE((p) => ({
      ...p,
      pecasPorPlaca: 1,
      tempoImpressaoMin: Math.max(0, Number(q.get('min')) || 0),
      purgaG: Math.max(0, Number(q.get('purga')) || 0),
      filamentos: gs.map((g, i) => ({ ...(p.filamentos[i] ?? p.filamentos[0]), modo: 'gramas' as const, gramas: Math.round(g * 10) / 10, metros: 0 })),
    }));
    if (q.get('nome')) setNomePeca(q.get('nome')!.slice(0, 80));
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      setUserId(user.id);
      carregar(user.id);
      supabase.from('prod_perfis').select('role').eq('id', user.id).maybeSingle()
        .then(({ data }) => setIsAdmin(data?.role === 'admin'));
    });
  }, [carregar]);

  const flash = (t: string) => { setMsg(t); setTimeout(() => setMsg(''), 3000); };
  const deTipo = (t: TipoPerfil) => perfis.filter(p => p.tipo === t);

  function aplicar(t: 'impressora' | 'geral', id: string) {
    const p = perfis.find(x => x.id === id);
    if (t === 'impressora') setSelImp(id); else setSelGeral(id);
    if (!p) return;
    setE(prev => {
      const n = { ...prev } as Record<string, unknown>;
      for (const k of t === 'impressora' ? CAMPOS_IMPRESSORA : CAMPOS_GERAL) if (typeof p.dados[k] === 'number') n[k] = p.dados[k];
      return n as EntradaCalc;
    });
  }

  async function guardar(t: 'impressora' | 'geral') {
    if (!userId) return;
    const atual = t === 'impressora' ? selImp : selGeral;
    const campos = t === 'impressora' ? CAMPOS_IMPRESSORA : CAMPOS_GERAL;
    const dados: Record<string, number> = {};
    for (const k of campos) if (typeof e[k] === "number") dados[k] = e[k] as number;
    if (atual) {
      const { error } = await supabase.from('prod_calc_perfis').update({ dados }).eq('id', atual);
      if (error) return flash('Erro ao guardar: ' + error.message);
      flash('Perfil atualizado.');
    } else {
      const nome = window.prompt(t === 'impressora' ? 'Nome da impressora (ex.: Bambu A1)' : 'Nome do perfil (ex.: Venda na loja)');
      if (!nome?.trim()) return;
      const { data, error } = await supabase.from('prod_calc_perfis').insert({ tipo: t, nome: nome.trim().slice(0, 80), dados }).select('id').single();
      if (error) return flash('Erro ao guardar: ' + error.message);
      if (t === 'impressora') setSelImp(data.id); else setSelGeral(data.id);
      flash('Perfil criado.');
    }
    carregar(userId);
  }

  async function apagar(id: string) {
    if (!userId || !window.confirm('Apagar este perfil?')) return;
    const { error } = await supabase.from('prod_calc_perfis').delete().eq('id', id);
    if (error) return flash('Erro ao apagar: ' + error.message);
    if (selImp === id) setSelImp('');
    if (selGeral === id) setSelGeral('');
    carregar(userId);
  }

  async function criarMaterial() {
    if (!userId || !novoMat.nome.trim()) return flash('Dá um nome ao filamento (ex.: PLA Elegoo preto).');
    const { error } = await supabase.from('prod_calc_perfis').insert({
      tipo: 'material', nome: novoMat.nome.trim().slice(0, 80), material: novoMat.material,
      dados: { precoBobine: novoMat.precoBobine, pesoBobine: novoMat.pesoBobine },
    });
    if (error) return flash('Erro ao guardar: ' + error.message);
    setNovoMat(m => ({ ...m, nome: '' }));
    flash('Filamento guardado.');
    carregar(userId);
  }

  const setFil = (k: number, patch: Partial<FilamentoUsado>) =>
    set('filamentos', e.filamentos.map((f, i) => (i === k ? { ...f, ...patch } : f)));
  const usarMaterial = (k: number, id: string) => {
    const p = perfis.find(x => x.id === id);
    if (p) setFil(k, { material: p.material ?? 'PLA', precoBobine: p.dados.precoBobine ?? 0, pesoBobine: p.dados.pesoBobine ?? 1000 });
  };

  const materiaisPorTipo = useMemo(() => {
    const g: Record<string, Perfil[]> = {};
    for (const p of deTipo('material')) (g[p.material ?? 'Outro'] ??= []).push(p);
    for (const k in g) g[k].sort((a, b) => (a.dados.precoBobine / (a.dados.pesoBobine || 1000)) - (b.dados.precoBobine / (b.dados.pesoBobine || 1000)));
    return g;
  }, [perfis]); // eslint-disable-line react-hooks/exhaustive-deps

  function usarEstimativa(nome: string, est: Estimativa, porPlaca: number) {
    setNomePeca(nome);
    setE((p) => ({
      ...p,
      pecasPorPlaca: porPlaca,
      tempoImpressaoMin: Math.round(est.minutos * porPlaca),
      purgaG: Math.round(est.purgaG * porPlaca * 10) / 10,
      filamentos: (est.porCor.length ? est.porCor : [{ cor: '', gramas: est.gramas }]).map((c, i) => ({
        ...(p.filamentos[i] ?? p.filamentos[0]), modo: 'gramas' as const, gramas: Math.round(c.gramas * porPlaca * 10) / 10, metros: 0,
      })),
    }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    flash('Valores da estimativa colocados na calculadora.');
  }

  const partes = PARTES.filter(([k]) => r.porUnidade[k] > 0.0005);
  const maior = [...partes].sort((a, b) => r.porUnidade[b[0]] - r.porUnidade[a[0]])[0];

  const seletorPerfil = (t: 'impressora' | 'geral', sel: string) => (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <select aria-label={t === 'impressora' ? 'Perfil de impressora' : 'Perfil de custos gerais'} style={{ ...st.input, width: 'auto', minWidth: 170 }}
        value={sel} onChange={ev => aplicar(t, ev.target.value)}>
        <option value="">{deTipo(t).length ? '— escolher perfil —' : '— sem perfis —'}</option>
        {deTipo(t).map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
      <button type="button" style={st.ghost} onClick={() => guardar(t)}>{sel ? 'Atualizar perfil' : 'Guardar como perfil'}</button>
      {sel && <button type="button" style={st.ghost} onClick={() => (t === 'impressora' ? setSelImp('') : setSelGeral(''))}>Novo</button>}
      {sel && <button type="button" style={st.danger} onClick={() => apagar(sel)} aria-label="Apagar perfil">Apagar</button>}
    </div>
  );

  return (
    <div className="pp3d-calc">
      <style>{`@media(max-width:960px){.pp3d-calc .pp3d-calc-grid{grid-template-columns:minmax(0,1fr)!important}.pp3d-calc aside{position:static!important;order:-1}}
        @media(max-width:600px){.pp3d-calc .fil-row{grid-template-columns:1fr 1fr!important}}`}</style>
      {msg && <div role="status" style={{ position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', background: '#1e293b', color: '#f1f5f9', padding: '10px 18px', borderRadius: 10, fontSize: 14, zIndex: 50 }}>{msg}</div>}
      <div className="pp3d-calc-grid" style={st.grid}>
        <div>
          {isAdmin && <EstimativaLote base={e} onUsar={usarEstimativa} card={st.card} btn={st.btn} ghost={st.ghost} h2={st.h2} sub={st.sub} />}
          <Seccao titulo="Peça" sub="Valores do fatiador para a placa inteira.">
            <div style={st.fields}>
              <label style={st.label}><span>Nome da peça</span><input style={st.input} value={nomePeca} onChange={ev => setNomePeca(ev.target.value)} placeholder="Ex.: porta-chaves" /></label>
              <Campo label="Peças por placa" value={e.pecasPorPlaca} min={1} step="1" onChange={v => set('pecasPorPlaca', v)} />
              <Campo label="Tempo de impressão (min)" hint="da placa inteira" value={e.tempoImpressaoMin} onChange={v => set('tempoImpressaoMin', v)} />
              <Campo label="Quantidade encomendada" value={e.quantidade} min={1} step="1" onChange={v => set('quantidade', v)} />
            </div>
            <h2 style={{ ...st.h2, marginTop: 20 }}>Filamentos usados</h2>
            <p style={st.sub}>Uma linha por filamento (multicor = várias linhas). Escolhe um perfil guardado ou escreve o preço.</p>
            {e.filamentos.map((f, k) => (
              <div key={k} className="fil-row" style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr 1fr 1fr 1fr 42px', gap: 8, alignItems: 'end', marginBottom: 10 }}>
                <label style={st.label}><span>Perfil</span>
                  <select style={st.input} value="" onChange={ev => usarMaterial(k, ev.target.value)}>
                    <option value="">{f.material} · {eur(f.precoBobine / (f.pesoBobine || 1000) * 1000)}/kg</option>
                    {Object.entries(materiaisPorTipo).map(([tipo, ps]) => (
                      <optgroup key={tipo} label={tipo}>{ps.map(p => <option key={p.id} value={p.id}>{p.nome} — {eur(p.dados.precoBobine / (p.dados.pesoBobine || 1000) * 1000)}/kg</option>)}</optgroup>
                    ))}
                  </select>
                </label>
                <label style={st.label}><span>Material</span>
                  <select style={st.input} value={f.material} onChange={ev => setFil(k, { material: ev.target.value })}>
                    {Object.keys(MATERIAIS).map(m => <option key={m}>{m}</option>)}
                  </select>
                </label>
                <label style={st.label}><span>{f.modo === 'gramas' ? 'Peso (g)' : 'Comprimento (m)'}</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input type="number" min={0} step="any" style={st.input} value={f.modo === 'gramas' ? f.gramas : f.metros}
                      onChange={ev => setFil(k, f.modo === 'gramas' ? { gramas: Number(ev.target.value) } : { metros: Number(ev.target.value) })} />
                    <button type="button" style={{ ...st.ghost, padding: '0 8px' }} title="Trocar entre gramas e metros"
                      onClick={() => setFil(k, { modo: f.modo === 'gramas' ? 'metros' : 'gramas' })}>{f.modo === 'gramas' ? 'm' : 'g'}</button>
                  </div>
                </label>
                <Campo label="Preço bobine (€)" value={f.precoBobine} onChange={v => setFil(k, { precoBobine: v })} />
                <Campo label="Peso bobine (g)" value={f.pesoBobine} onChange={v => setFil(k, { pesoBobine: v })} />
                <button type="button" style={st.x} aria-label="Remover filamento" disabled={e.filamentos.length === 1}
                  onClick={() => set('filamentos', e.filamentos.filter((_, i) => i !== k))}>×</button>
              </div>
            ))}
            <button type="button" style={st.add} onClick={() => set('filamentos', [...e.filamentos, { ...e.filamentos[0], gramas: 0, metros: 0 }])}>+ Filamento</button>
            <div style={{ ...st.fields, marginTop: 14 }}>
              <Campo label="Purga / desperdício AMS (g)" hint="trocas de cor, “poop”" value={e.purgaG} onChange={v => set('purgaG', v)} />
            </div>
          </Seccao>

          <Seccao titulo="Impressora e energia" sub="Usa o consumo médio real, não a potência da fonte (80–150 W é o habitual)." extra={seletorPerfil('impressora', selImp)}>
            <div style={st.fields}>
              <Campo label="Consumo médio (W)" value={e.consumoW} onChange={v => set('consumoW', v)} />
              <Campo label="Preço da impressora (€)" value={e.precoMaquina} onChange={v => set('precoMaquina', v)} />
              <Campo label="Pagar a máquina em (meses)" value={e.amortMeses} onChange={v => set('amortMeses', v)} />
              <Campo label="Horas de impressão por dia" value={e.horasDia} onChange={v => set('horasDia', v)} />
              <Campo label="Dias por mês" value={e.diasMes} onChange={v => set('diasMes', v)} />
              <Campo label="Manutenção (€/hora)" hint="bicos, correias, placa" value={e.manutencaoHora} onChange={v => set('manutencaoHora', v)} />
              <Campo label="Taxa de falhas (%)" value={e.taxaFalhas} onChange={v => set('taxaFalhas', v)} />
            </div>
            <h2 style={{ ...st.h2, marginTop: 20 }}>Estimativa sem slicer</h2>
            <p style={st.sub}>Usado nas estimativas dos modelos do pp3d{isAdmin ? ' e dos ficheiros largados acima' : ''}. Para calibrar: fatia uma peça no slicer e divide o valor do slicer pelo estimado.</p>
            <div style={st.fields}>
              <Campo label="Altura de camada (mm)" value={e.alturaCamada ?? 0.2} onChange={v => set('alturaCamada', v)} />
              <Campo label="Enchimento (%)" value={e.enchimentoPct ?? 15} onChange={v => set('enchimentoPct', v)} />
              <Campo label="Fluxo médio (mm³/s)" hint="Bambu/AMS ≈ 8–12 · Ender ≈ 4–6" value={e.velocidadeMm3s ?? 8} onChange={v => set('velocidadeMm3s', v)} />
              <Campo label="Purga por troca de cor (g)" value={e.purgaTrocaG ?? 0.5} onChange={v => set('purgaTrocaG', v)} />
              <Campo label="Tempo por troca de cor (s)" value={e.tempoTrocaS ?? 45} onChange={v => set('tempoTrocaS', v)} />
              <Campo label="Calibração gramas (×)" hint="gramas do slicer ÷ estimadas" value={e.fatorGramas ?? 1} onChange={v => set('fatorGramas', v)} />
              <Campo label="Calibração tempo (×)" hint="tempo do slicer ÷ estimado" value={e.fatorTempo ?? 1} onChange={v => set('fatorTempo', v)} />
            </div>
            <p style={{ ...st.hint, marginTop: 10 }}>A máquina custa-te {eur(r.amortHora)} por hora de impressão até estar paga.</p>
          </Seccao>

          <Seccao titulo="Custos gerais e venda" sub="Eletricidade, a tua hora, margem e impostos." extra={seletorPerfil('geral', selGeral)}>
            <div style={st.fields}>
              <Campo label="Eletricidade (€/kWh)" hint="Portugal: 0,15–0,25" value={e.precoKWh} onChange={v => set('precoKWh', v)} />
              <Campo label="Valor da tua hora (€)" value={e.valorHora} onChange={v => set('valorHora', v)} />
              <Campo label="Preparação por placa (min)" hint="fatiar, montar, limpar" value={e.prepMin} onChange={v => set('prepMin', v)} />
              <Campo label="Pós-processamento por peça (min)" hint="suportes, lixar" value={e.posProcMin} onChange={v => set('posProcMin', v)} />
              <Campo label="Pintura / montagem por peça (min)" value={e.pinturaMin} onChange={v => set('pinturaMin', v)} />
              <Campo label="Embalagem por peça (€)" value={e.embalagem} onChange={v => set('embalagem', v)} />
              <Campo label="Margem de lucro (%)" value={e.margem} onChange={v => set('margem', v)} />
              <Campo label="Comissão da plataforma (%)" hint="Etsy, Vinted, pagamentos" value={e.comissaoPct} onChange={v => set('comissaoPct', v)} />
              <Campo label="Comissão fixa por venda (€)" value={e.comissaoFixa} onChange={v => set('comissaoFixa', v)} />
              <label style={st.label}><span>IVA</span>
                <select style={st.input} value={e.ivaPct} onChange={ev => set('ivaPct', Number(ev.target.value))}>
                  <option value={0}>Isento (art. 53.º)</option><option value={6}>6%</option><option value={13}>13%</option><option value={23}>23%</option>
                </select>
              </label>
            </div>
          </Seccao>

          <Seccao titulo="Extras desta peça">
            {e.componentes.map((c, k) => (
              <div key={k} className="fil-row" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 42px', gap: 8, alignItems: 'end', marginBottom: 10 }}>
                <label style={st.label}><span>Componente</span><input style={st.input} value={c.nome}
                  onChange={ev => set('componentes', e.componentes.map((x, i) => (i === k ? { ...x, nome: ev.target.value } : x)))} /></label>
                <Campo label="Qtd por peça" value={c.qtd} onChange={v => set('componentes', e.componentes.map((x, i) => (i === k ? { ...x, qtd: v } : x)))} />
                <Campo label="Preço unit. (€)" value={c.preco} onChange={v => set('componentes', e.componentes.map((x, i) => (i === k ? { ...x, preco: v } : x)))} />
                <button type="button" style={st.x} aria-label="Remover componente" onClick={() => set('componentes', e.componentes.filter((_, i) => i !== k))}>×</button>
              </div>
            ))}
            <button type="button" style={st.add} onClick={() => set('componentes', [...e.componentes, { nome: 'Argola', qtd: 1, preco: 0.02 }])}>+ Componente (argola, íman, inserto…)</button>
            <div style={{ ...st.fields, marginTop: 14 }}>
              <Campo label="Consumíveis (€)" hint="tinta, primário, cola" value={e.consumiveis} onChange={v => set('consumiveis', v)} />
              <Campo label="Licença do modelo (€)" hint="STL com licença comercial" value={e.licenca} onChange={v => set('licenca', v)} />
              <Campo label="Repartir licença por (peças)" value={e.licencaPecas} min={1} onChange={v => set('licencaPecas', v)} />
              <Campo label="Modelação / design (€)" hint="por encomenda" value={e.modelacao} onChange={v => set('modelacao', v)} />
              <Campo label="Envio cobrado (€)" hint="soma ao total da encomenda" value={e.envio} onChange={v => set('envio', v)} />
            </div>
          </Seccao>

          <Seccao titulo={modo === 'admin' ? 'Filamentos por tipo e preço' : 'Os meus filamentos'} sub="Guarda cada filamento com o preço que pagaste; aparecem no seletor “Perfil” acima, agrupados por tipo e do mais barato ao mais caro.">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10, alignItems: 'end' }}>
              <label style={st.label}><span>Nome</span><input style={st.input} value={novoMat.nome} placeholder="Ex.: PLA Elegoo preto" onChange={ev => setNovoMat(m => ({ ...m, nome: ev.target.value }))} /></label>
              <label style={st.label}><span>Tipo</span><select style={st.input} value={novoMat.material} onChange={ev => setNovoMat(m => ({ ...m, material: ev.target.value }))}>{Object.keys(MATERIAIS).map(m => <option key={m}>{m}</option>)}</select></label>
              <Campo label="Preço bobine (€)" value={novoMat.precoBobine} onChange={v => setNovoMat(m => ({ ...m, precoBobine: v }))} />
              <Campo label="Peso bobine (g)" value={novoMat.pesoBobine} onChange={v => setNovoMat(m => ({ ...m, pesoBobine: v }))} />
              <button type="button" style={st.btn} onClick={criarMaterial}>Guardar filamento</button>
            </div>
            {Object.keys(materiaisPorTipo).length > 0 && (
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 16 }}>
                <tbody>
                  {Object.entries(materiaisPorTipo).map(([tipo, ps]) => ps.map((p, i) => (
                    <tr key={p.id}>
                      <td style={{ ...st.td, color: i ? 'transparent' : '#60a5fa', fontWeight: 800, width: 90 }}>{tipo}</td>
                      <td style={st.td}>{p.nome}</td>
                      <td style={st.tdR}>{eur(p.dados.precoBobine)} / {p.dados.pesoBobine} g</td>
                      <td style={{ ...st.tdR, fontWeight: 700 }}>{eur(p.dados.precoBobine / (p.dados.pesoBobine || 1000) * 1000)}/kg</td>
                      <td style={{ ...st.tdR, width: 70 }}><button type="button" style={{ ...st.danger, padding: '4px 10px', minHeight: 0 }} onClick={() => apagar(p.id)}>Apagar</button></td>
                    </tr>
                  )))}
                </tbody>
              </table>
            )}
          </Seccao>
        </div>

        <aside aria-live="polite" style={{ ...st.card, position: 'sticky', top: 16 }}>
          <div style={{ fontSize: 13, color: '#8a96aa' }}>Preço sugerido por peça{nomePeca ? ` — ${nomePeca}` : ''}</div>
          <div style={{ fontSize: 46, fontWeight: 900, lineHeight: 1.05, color: '#f1f5f9', margin: '6px 0 2px', fontVariantNumeric: 'tabular-nums' }}>{eur(r.final)}</div>
          <div style={{ fontSize: 13, color: '#8a96aa' }}>
            {e.ivaPct ? `com IVA · ${eur(r.semIVA)} sem IVA` : 'sem IVA'} · {r.gramasPorPeca.toFixed(0)} g · {r.minutosPorPeca.toFixed(0)} min por peça
          </div>
          <div style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', margin: '16px 0 10px', background: '#1e293b' }}>
            {partes.map(([k, n, c]) => <i key={k} title={n} style={{ display: 'block', width: `${(r.porUnidade[k] / r.custo) * 100}%`, background: c }} />)}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {partes.map(([k, n, c]) => (
                <tr key={k}><td style={st.td}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: c, marginRight: 8 }} />{n}</td><td style={st.tdR}>{eur(r.porUnidade[k])}</td></tr>
              ))}
              <tr><td style={{ ...st.td, fontWeight: 800, color: '#f1f5f9' }}>Custo de produção</td><td style={{ ...st.tdR, fontWeight: 800 }}>{eur(r.custo)}</td></tr>
              <tr><td style={st.td}>Lucro ({e.margem}%)</td><td style={{ ...st.tdR, color: '#34d399' }}>{eur(r.lucro)}</td></tr>
              {r.comissao > 0.0005 && <tr><td style={st.td}>Comissão da plataforma</td><td style={st.tdR}>{eur(r.comissao)}</td></tr>}
              {r.iva > 0.0005 && <tr><td style={st.td}>IVA</td><td style={st.tdR}>{eur(r.iva)}</td></tr>}
              {(e.quantidade > 1 || e.envio > 0) && <tr><td style={{ ...st.td, fontWeight: 800, color: '#f1f5f9' }}>Total da encomenda ({e.quantidade} un.{e.envio ? ' + envio' : ''})</td><td style={{ ...st.tdR, fontWeight: 800 }}>{eur(r.totalEncomenda)}</td></tr>}
            </tbody>
          </table>
          <h3 style={{ fontSize: 14, color: '#f1f5f9', margin: '18px 0 6px' }}>Com desconto</h3>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {r.descontos.map(d => (
                <tr key={d.pct}><td style={st.td}>−{d.pct}%</td><td style={st.tdR}>{eur(d.preco)}</td>
                  <td style={{ ...st.tdR, color: d.lucro < 0 ? '#f87171' : '#34d399' }}>{d.lucro < 0 ? 'prejuízo ' : 'lucro '}{eur(Math.abs(d.lucro))}</td></tr>
              ))}
            </tbody>
          </table>
          {maior && (
            <p style={{ background: 'rgba(37,99,235,0.12)', borderRadius: 8, padding: '10px 12px', fontSize: 13, color: '#cbd5e1', marginTop: 14, marginBottom: 0 }}>
              O que mais pesa: {maior[1].toLowerCase()} ({((r.porUnidade[maior[0]] / r.custo) * 100).toFixed(0)}% do custo).
              {maior[0] === 'maoObra' && e.pecasPorPlaca < 2 ? ' Imprimir várias peças por placa reduz a preparação por peça.' : ''}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
