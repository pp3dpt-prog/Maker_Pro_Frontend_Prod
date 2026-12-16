'use client';
// 🧮 Contas do orçamento (só admin): peças com custo real (compras ligadas ao pedido, gastos de
// stock), mão de obra, portes, deslocação e outros. Peças com preço pela regra da categoria.
// Peças "a encomendar" (ainda não compradas): fornecedor, link, custo e portes previstos; quando o
// cliente aceita, passam sozinhas a um pedido "por encomendar" em Compras (lembrete).
// O cliente só vê o total — "Usar no orçamento" passa-o para o campo de preço do orçamento.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { confirmar } from '@/lib/admin/dialogo';
import type { Artigo } from '@/components/admin/carteira/dados';
import { carregarRegras, sugerirPreco, margemPct, type RegraPreco } from '@/components/admin/carteira/precos';

type Tipo = 'peca' | 'mao_obra' | 'portes' | 'deslocacao' | 'outro';
interface LinhaOrc {
  id: string; tipo: Tipo; descricao: string; artigo_id: string | null; origem: 'compra' | 'stock' | 'manual' | 'a_encomendar';
  origem_id: string | null; quantidade: number; custo_unit_cents: number | null; preco_unit_cents: number; ordem: number;
  fornecedor: string | null; fornecedor_id: string | null; link_compra: string | null; portes_cents: number | null;
}
const custoLinha = (l: LinhaOrc) => l.quantidade * (l.custo_unit_cents ?? 0) + (l.portes_cents ?? 0);
const ESTADO_ENC: Record<string, [string, string]> = {
  por_encomendar: ['🔔 por encomendar', '#f472b6'], encomendada: ['📦 encomendada', '#fbbf24'],
  recebida: ['✅ recebida', '#34d399'], cancelada: ['✖ pedido cancelado', '#94a3b8'],
};
const TIPO_LABEL: Record<Tipo, string> = { peca: '🔩 Peça', mao_obra: '🛠️ Mão de obra', portes: '📦 Portes', deslocacao: '🚗 Deslocação', outro: '➕ Outro' };

const eur = (c: number | null | undefined) => c == null ? '—'
  : (c / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const num = (v: string) => { const n = parseFloat(v.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };

const cel: React.CSSProperties = { padding: '7px 8px', fontSize: 13, color: '#cbd5e1', borderBottom: '1px solid #1e293b', verticalAlign: 'middle' };
const inp: React.CSSProperties = { width: '100%', background: '#080c10', border: '1px solid #1e293b', borderRadius: 6, padding: '6px 8px', color: '#f1f5f9', fontSize: 13, boxSizing: 'border-box', fontFamily: 'inherit' };
const btn = (cor = '#1d4ed8', cheio = true): React.CSSProperties => ({
  padding: '7px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
  background: cheio ? cor : 'transparent', color: cheio ? '#fff' : cor, border: cheio ? 'none' : `1px solid ${cor}66`,
});

export default function ContasOrcamento({ pedidoId, referencia, estado, onUsarTotal }: {
  pedidoId: string; referencia: string | null; estado: string; onUsarTotal: (euros: number) => void;
}) {
  const [linhas, setLinhas] = useState<LinhaOrc[]>([]);
  const [artigos, setArtigos] = useState<Artigo[]>([]);
  const [regras, setRegras] = useState<RegraPreco[]>([]);
  const [pendentes, setPendentes] = useState(0);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [nova, setNova] = useState<'' | 'stock' | 'manual' | 'encomendar'>('');
  const [estadosEnc, setEstadosEnc] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('prod_orcamento_linhas').select('*').eq('pedido_id', pedidoId).order('ordem');
    if (error) { setMsg('Erro: ' + error.message); return; }
    const ls = ((data ?? []) as any[]).map(l => ({ ...l, quantidade: Number(l.quantidade), custo_unit_cents: l.custo_unit_cents == null ? null : Number(l.custo_unit_cents), preco_unit_cents: Number(l.preco_unit_cents) })) as LinhaOrc[];
    setLinhas(ls);
    const ligadas = ls.filter(l => l.origem === 'a_encomendar' && l.origem_id).map(l => l.origem_id!) ;
    if (ligadas.length) {
      const { data: el } = await supabase.from('prod_inv_encomenda_linhas').select('id, prod_inv_encomendas(estado)').in('id', ligadas);
      setEstadosEnc(Object.fromEntries(((el ?? []) as any[]).map(x => [x.id, x.prod_inv_encomendas?.estado ?? ''])));
    }
    // Compras / gastos de stock ligados ao pedido que ainda não estão nas contas
    const [{ data: lc }, { data: mv }] = await Promise.all([
      supabase.from('prod_inv_encomenda_linhas').select('id').eq('pedido_id', pedidoId),
      supabase.from('prod_inv_movimentos').select('id').eq('pedido_id', pedidoId).eq('tipo', 'reparacao').is('fornecedor_encomenda_id', null),
    ]);
    const ja = new Set(ls.map(l => l.origem_id).filter(Boolean));
    setPendentes([...(lc ?? []), ...(mv ?? [])].filter((x: { id: string }) => !ja.has(x.id)).length);
  }, [pedidoId]);

  useEffect(() => {
    carregar();
    carregarRegras().then(setRegras);
    supabase.from('prod_inv_stock').select('*').eq('ativo', true).order('nome').then(({ data }) => setArtigos((data ?? []) as Artigo[]));
  }, [carregar]);

  const porArtigo = useMemo(() => Object.fromEntries(artigos.map(a => [a.id, a])), [artigos]);
  const precoPeca = (artigoId: string | null, custoUnit: number | null) => {
    const a = artigoId ? porArtigo[artigoId] : null;
    return sugerirPreco(regras, a?.categoria ?? 'peca_reparacao', a?.unidade ?? 'un', custoUnit)?.sugerido ?? Math.round(custoUnit ?? 0);
  };

  // Importa as linhas de compra (custo + parte dos portes) e os gastos de stock ligados a este pedido
  async function importar() {
    setBusy(true); setMsg('');
    const ja = new Set(linhas.map(l => l.origem_id).filter(Boolean));
    const novas: Record<string, unknown>[] = [];
    let ordem = linhas.length;

    const { data: lc } = await supabase.from('prod_inv_encomenda_linhas')
      .select('id, artigo_id, descricao, quantidade, total_cents, encomenda_id, prod_inv_encomendas(fornecedor, referencia, portes_cents, prod_inv_encomenda_linhas(total_cents))')
      .eq('pedido_id', pedidoId);
    for (const l of (lc ?? []) as any[]) {
      if (ja.has(l.id)) continue;
      const enc = l.prod_inv_encomendas;
      const soma = (enc?.prod_inv_encomenda_linhas ?? []).reduce((a: number, x: { total_cents: number }) => a + x.total_cents, 0);
      const portes = soma > 0 ? (enc?.portes_cents ?? 0) * l.total_cents / soma : 0;
      const qtd = Number(l.quantidade);
      const custoUnit = (l.total_cents + portes) / qtd;
      const a = l.artigo_id ? porArtigo[l.artigo_id] : null;
      novas.push({
        pedido_id: pedidoId, tipo: 'peca', origem: 'compra', origem_id: l.id, artigo_id: l.artigo_id,
        descricao: [a ? [a.nome, a.cor].filter(Boolean).join(' ') : l.descricao || 'Peça', enc?.fornecedor && `(${enc.fornecedor})`].filter(Boolean).join(' '),
        quantidade: qtd, custo_unit_cents: Math.round(custoUnit * 100) / 100, preco_unit_cents: precoPeca(l.artigo_id, custoUnit), ordem: ordem++,
      });
    }
    const { data: mv } = await supabase.from('prod_inv_movimentos')
      .select('id, artigo_id, quantidade, valor_cents').eq('pedido_id', pedidoId).eq('tipo', 'reparacao').is('fornecedor_encomenda_id', null);
    for (const m of (mv ?? []) as any[]) {
      if (ja.has(m.id)) continue;
      const a = porArtigo[m.artigo_id];
      const qtd = Number(m.quantidade);
      const custoUnit = m.valor_cents != null ? m.valor_cents / qtd : a?.custo_unit_cents != null ? Number(a.custo_unit_cents) : null;
      novas.push({
        pedido_id: pedidoId, tipo: 'peca', origem: 'stock', origem_id: m.id, artigo_id: m.artigo_id,
        descricao: a ? [a.nome, a.cor].filter(Boolean).join(' ') + ' (stock)' : 'Peça do stock',
        quantidade: qtd, custo_unit_cents: custoUnit, preco_unit_cents: precoPeca(m.artigo_id, custoUnit), ordem: ordem++,
      });
    }
    if (!novas.length) { setBusy(false); setMsg('Nada novo para importar.'); return; }
    const { error } = await supabase.from('prod_orcamento_linhas').insert(novas);
    setBusy(false);
    if (error) setMsg('Erro: ' + error.message); else { setMsg(`✓ ${novas.length} linha(s) importada(s)`); carregar(); }
  }

  async function atualizar(l: LinhaOrc, patch: Partial<LinhaOrc>) {
    setLinhas(ls => ls.map(x => x.id === l.id ? { ...x, ...patch } : x));
    const { error } = await supabase.from('prod_orcamento_linhas').update(patch).eq('id', l.id);
    if (error) { setMsg('Erro: ' + error.message); carregar(); }
  }
  async function remover(l: LinhaOrc) {
    const extra = l.origem === 'stock' ? '\n\nO gasto de stock continua registado no inventário (apaga-o lá se não foi usado).'
      : l.origem === 'a_encomendar' && l.origem_id ? '\n\nO pedido ao fornecedor já criado continua em Compras (cancela-o lá se já não for preciso).' : '';
    if (!await confirmar(`Tirar "${l.descricao}" das contas?${extra}`)) return;
    await supabase.from('prod_orcamento_linhas').delete().eq('id', l.id);
    carregar();
  }

  const totalPreco = linhas.reduce((a, l) => a + l.quantidade * l.preco_unit_cents, 0);
  const totalCusto = linhas.reduce((a, l) => a + custoLinha(l), 0);
  const aEncomendar = linhas.filter(l => l.origem === 'a_encomendar');
  const semPedido = aEncomendar.filter(l => !l.origem_id);
  const jaAceite = ['aceite', 'aguardar_pecas', 'em_producao'].includes(estado);
  async function criarPedidosJa() {
    setBusy(true); setMsg('');
    const { data, error } = await supabase.rpc('criar_pedidos_fornecedor_orcamento', { p_pedido: pedidoId });
    setBusy(false);
    if (error) setMsg('Erro: ' + error.message); else { setMsg(`✓ ${data ?? 0} peça(s) passaram para Compras → Por encomendar`); carregar(); }
  }
  const totalPecas = linhas.filter(l => l.tipo === 'peca').reduce((a, l) => a + l.quantidade * l.preco_unit_cents, 0);
  const totalFinal = Math.round(totalPreco) / 100;

  return (
    <div>
      <p style={{ margin: '0 0 12px', fontSize: 12, color: '#8a96aa', lineHeight: 1.6 }}>
        Só tu vês estas contas. O cliente recebe apenas o total. As peças entram com o custo real (portes incluídos) e o preço da regra da categoria, que podes alterar linha a linha.
        As peças <b>a encomendar</b> passam sozinhas a um pedido ao fornecedor (“Por encomendar”, em Compras) quando o cliente aceita o orçamento.
      </p>

      {pendentes > 0 && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 12px', background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: 10, marginBottom: 12 }}>
          <span style={{ fontSize: 13, color: '#fde68a', flex: 1 }}>
            {pendentes} compra(s) ou gasto(s) de stock ligados a {referencia ?? 'este pedido'} ainda não estão nas contas.
          </span>
          <button style={btn('#b45309')} disabled={busy} onClick={importar}>⤵ Importar</button>
        </div>
      )}

      {semPedido.length > 0 && jaAceite && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 12px', background: 'rgba(244,114,182,0.08)', border: '1px solid rgba(244,114,182,0.3)', borderRadius: 10, marginBottom: 12 }}>
          <span style={{ fontSize: 13, color: '#f9a8d4', flex: 1 }}>{semPedido.length} peça(s) a encomendar ainda sem pedido ao fornecedor (o orçamento já foi aceite).</span>
          <button style={btn('#db2777')} disabled={busy} onClick={criarPedidosJa}>🔔 Criar pedido(s) agora</button>
        </div>
      )}

      {linhas.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 12 }}>
          <thead>
            <tr>
              {['Linha', 'Qtd', 'Custo/un', 'Preço/un', 'Total', ''].map(h => (
                <th key={h} style={{ ...cel, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#8a96aa', textAlign: h === 'Linha' ? 'left' : 'right' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map(l => {
              const sub = l.quantidade * l.preco_unit_cents;
              const abaixo = l.custo_unit_cents != null && l.preco_unit_cents < l.custo_unit_cents;
              return (
                <tr key={l.id}>
                  <td style={cel}>
                    <div style={{ fontSize: 11, color: '#64748b' }}>
                      {TIPO_LABEL[l.tipo]}{l.origem === 'compra' ? ' · compra' : l.origem === 'stock' ? ' · stock' : ''}
                      {l.origem === 'a_encomendar' && <>
                        {' · '}<span style={{ color: '#f9a8d4' }}>a encomendar{l.fornecedor ? ` a ${l.fornecedor}` : ''}</span>
                        {l.portes_cents ? ` · portes ${eur(l.portes_cents)}` : ''}
                        {l.link_compra && <> · <a href={l.link_compra} target="_blank" rel="noreferrer" style={{ color: '#60a5fa' }}>link</a></>}
                        {' · '}{l.origem_id
                          ? <span style={{ color: ESTADO_ENC[estadosEnc[l.origem_id]]?.[1] ?? '#94a3b8' }}>{ESTADO_ENC[estadosEnc[l.origem_id]]?.[0] ?? 'pedido criado'}</span>
                          : <span>pedido criado quando o cliente aceitar</span>}
                      </>}
                    </div>
                    <input defaultValue={l.descricao} style={{ ...inp, minWidth: 160 }} onBlur={e => e.target.value.trim() && e.target.value !== l.descricao && atualizar(l, { descricao: e.target.value.trim() })} />
                  </td>
                  <td style={{ ...cel, width: 70 }}>
                    <input defaultValue={String(l.quantidade).replace('.', ',')} inputMode="decimal" style={{ ...inp, textAlign: 'right' }}
                      onBlur={e => { const q = num(e.target.value); if (q && q > 0 && q !== l.quantidade) atualizar(l, { quantidade: q }); }} />
                  </td>
                  <td style={{ ...cel, width: 95 }}>
                    <input defaultValue={l.custo_unit_cents == null ? '' : (l.custo_unit_cents / 100).toFixed(2).replace('.', ',')} placeholder="—" inputMode="decimal" style={{ ...inp, textAlign: 'right', color: '#94a3b8' }}
                      onBlur={e => { const v = e.target.value.trim() === '' ? null : num(e.target.value); const c = v == null ? null : Math.round(v * 10000) / 100; if (c !== l.custo_unit_cents) atualizar(l, { custo_unit_cents: c }); }} />
                  </td>
                  <td style={{ ...cel, width: 105 }}>
                    <input key={l.preco_unit_cents} defaultValue={(l.preco_unit_cents / 100).toFixed(2).replace('.', ',')} inputMode="decimal" style={{ ...inp, textAlign: 'right', borderColor: abaixo ? '#f87171' : '#1e293b' }}
                      onBlur={e => { const v = num(e.target.value); if (v != null && Math.round(v * 100) !== l.preco_unit_cents) atualizar(l, { preco_unit_cents: Math.round(v * 100) }); }} />
                    {l.tipo === 'peca' && l.custo_unit_cents != null && (() => {
                      const sug = precoPeca(l.artigo_id, l.custo_unit_cents + (l.portes_cents ?? 0) / l.quantidade);
                      return sug !== l.preco_unit_cents
                        ? <button onClick={() => atualizar(l, { preco_unit_cents: sug })} title="Preço pela regra da categoria" style={{ background: 'none', border: 'none', color: '#93c5fd', fontSize: 11, cursor: 'pointer', padding: '2px 0 0' }}>regra: {eur(sug)}</button>
                        : null;
                    })()}
                  </td>
                  <td style={{ ...cel, textAlign: 'right', fontWeight: 700, color: '#f1f5f9', whiteSpace: 'nowrap' }}>{eur(sub)}</td>
                  <td style={{ ...cel, width: 24 }}>
                    <button onClick={() => remover(l)} title="Tirar das contas" style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}>✕</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button style={btn('#f472b6', false)} onClick={() => setNova(nova === 'encomendar' ? '' : 'encomendar')}>+ Peça a encomendar</button>
        <button style={btn('#94a3b8', false)} onClick={() => setNova(nova === 'stock' ? '' : 'stock')}>+ Peça do stock</button>
        <button style={btn('#94a3b8', false)} onClick={() => setNova(nova === 'manual' ? '' : 'manual')}>+ Mão de obra / portes / outro</button>
        {pendentes === 0 && linhas.some(l => l.origem !== 'manual') && <span style={{ fontSize: 12, color: '#64748b', alignSelf: 'center' }}>Compras ligadas já importadas.</span>}
      </div>

      {nova === 'stock' && <NovaDoStock pedidoId={pedidoId} referencia={referencia} artigos={artigos} ordem={linhas.length} precoPeca={precoPeca} onDone={() => { setNova(''); carregar(); }} />}
      {nova === 'encomendar' && <NovaAEncomendar pedidoId={pedidoId} artigos={artigos} ordem={linhas.length} precoPeca={precoPeca} onDone={() => { setNova(''); carregar(); }} />}
      {nova === 'manual' && <NovaManual pedidoId={pedidoId} ordem={linhas.length} onDone={() => { setNova(''); carregar(); }} />}

      {linhas.length > 0 && (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', padding: '12px 14px', background: '#0a1120', borderRadius: 10 }}>
          <div style={{ fontSize: 12, color: '#8a96aa', lineHeight: 1.7 }}>
            Custo: <b style={{ color: '#cbd5e1' }}>{eur(totalCusto)}</b> · Peças: <b style={{ color: '#cbd5e1' }}>{eur(totalPecas)}</b> · Resto: <b style={{ color: '#cbd5e1' }}>{eur(totalPreco - totalPecas)}</b><br />
            {aEncomendar.length > 0 && <>A encomendar: <b style={{ color: '#f9a8d4' }}>{aEncomendar.length} peça(s) · {eur(aEncomendar.reduce((a, l) => a + custoLinha(l), 0))}</b><br /></>}
            Lucro: <b style={{ color: totalPreco - totalCusto >= 0 ? '#34d399' : '#f87171' }}>{eur(totalPreco - totalCusto)}</b>
            {totalPreco > 0 && <> ({Math.round(margemPct(totalPreco, totalCusto))}% do total)</>}
          </div>
          <div style={{ flex: 1 }} />
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, color: '#8a96aa', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Total ao cliente</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#86efac' }}>{eur(totalPreco)}</div>
          </div>
          <button style={btn('#15803d')} onClick={() => onUsarTotal(totalFinal)}>Usar no orçamento →</button>
        </div>
      )}
      {msg && <p style={{ margin: '8px 0 0', fontSize: 12, color: msg.startsWith('✓') || msg.startsWith('Nada') ? '#34d399' : '#f87171' }}>{msg}</p>}
    </div>
  );
}

// ─── Peça tirada do stock (regista o gasto no inventário e entra nas contas) ──
function NovaDoStock({ pedidoId, referencia, artigos, ordem, precoPeca, onDone }: {
  pedidoId: string; referencia: string | null; artigos: Artigo[]; ordem: number;
  precoPeca: (artigoId: string | null, custo: number | null) => number; onDone: () => void;
}) {
  const [artigoId, setArtigoId] = useState('');
  const [qtd, setQtd] = useState('1');
  const [baixa, setBaixa] = useState(true);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const a = artigos.find(x => x.id === artigoId);
  const ordenados = [...artigos].sort((x, y) => (x.categoria === 'peca_reparacao' ? 0 : 1) - (y.categoria === 'peca_reparacao' ? 0 : 1) || x.nome.localeCompare(y.nome));
  const custo = a?.custo_unit_cents != null ? Number(a.custo_unit_cents) : null;

  async function guardar() {
    const q = num(qtd);
    if (!a || !q || q <= 0) { setMsg('Escolhe o artigo e a quantidade.'); return; }
    setBusy(true); setMsg('');
    let origemId: string | null = null;
    if (baixa) {
      const { data, error } = await supabase.from('prod_inv_movimentos').insert({
        artigo_id: a.id, tipo: 'reparacao', quantidade: q, pedido_id: pedidoId, entidade: referencia,
        valor_cents: custo != null ? Math.round(custo * q) : null, pago: true, fatura_estado: 'sem_fatura',
        notas: `Usada em ${referencia ?? 'reparação'}`,
      }).select('id').single();
      if (error || !data) { setBusy(false); setMsg('Erro no stock: ' + (error?.message ?? '')); return; }
      origemId = data.id;
    }
    const { error } = await supabase.from('prod_orcamento_linhas').insert({
      pedido_id: pedidoId, tipo: 'peca', origem: baixa ? 'stock' : 'manual', origem_id: origemId, artigo_id: a.id,
      descricao: [a.nome, a.cor].filter(Boolean).join(' '), quantidade: q, custo_unit_cents: custo,
      preco_unit_cents: precoPeca(a.id, custo), ordem,
    });
    setBusy(false);
    if (error) setMsg('Erro: ' + error.message); else onDone();
  }

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: 10, background: '#0a1120', borderRadius: 10, marginBottom: 12 }}>
      <select value={artigoId} onChange={e => setArtigoId(e.target.value)} style={{ ...inp, width: 260 }}>
        <option value="">— artigo do inventário —</option>
        {ordenados.map(x => <option key={x.id} value={x.id}>{x.nome}{x.cor ? ` ${x.cor}` : ''} · {Number(x.stock).toLocaleString('pt-PT')} {x.unidade}</option>)}
      </select>
      <input value={qtd} onChange={e => setQtd(e.target.value)} inputMode="decimal" style={{ ...inp, width: 70 }} />
      {a && <span style={{ fontSize: 12, color: '#8a96aa' }}>custo {eur(custo)}/{a.unidade} → {eur(precoPeca(a.id, custo))}</span>}
      <label style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', gap: 5, alignItems: 'center' }}>
        <input type="checkbox" checked={baixa} onChange={e => setBaixa(e.target.checked)} /> dar saída do stock
      </label>
      <button style={btn()} disabled={busy} onClick={guardar}>{busy ? '…' : 'Adicionar'}</button>
      {msg && <span style={{ fontSize: 12, color: '#f87171' }}>{msg}</span>}
    </div>
  );
}

// ─── Mão de obra, portes, deslocação, outros ────────────────────────────────
function NovaManual({ pedidoId, ordem, onDone }: { pedidoId: string; ordem: number; onDone: () => void }) {
  const [tipo, setTipo] = useState<Tipo>('mao_obra');
  const [descricao, setDescricao] = useState('Mão de obra');
  const [qtd, setQtd] = useState('1');
  const [preco, setPreco] = useState('');
  const [custo, setCusto] = useState('');
  const [msg, setMsg] = useState('');

  function mudarTipo(t: Tipo) {
    setTipo(t);
    setDescricao({ peca: 'Peça', mao_obra: 'Mão de obra', portes: 'Portes de envio', deslocacao: 'Deslocação', outro: '' }[t]);
  }
  async function guardar() {
    const q = num(qtd), p = num(preco), c = custo.trim() ? num(custo) : null;
    if (!descricao.trim() || !q || q <= 0 || p == null) { setMsg('Indica a descrição, a quantidade e o preço.'); return; }
    const { error } = await supabase.from('prod_orcamento_linhas').insert({
      pedido_id: pedidoId, tipo, origem: 'manual', descricao: descricao.trim(), quantidade: q,
      preco_unit_cents: Math.round(p * 100), custo_unit_cents: c == null ? null : Math.round(c * 100), ordem,
    });
    if (error) setMsg('Erro: ' + error.message); else onDone();
  }

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: 10, background: '#0a1120', borderRadius: 10, marginBottom: 12 }}>
      <select value={tipo} onChange={e => mudarTipo(e.target.value as Tipo)} style={{ ...inp, width: 150 }}>
        {(Object.keys(TIPO_LABEL) as Tipo[]).map(t => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}
      </select>
      <input value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Descrição" style={{ ...inp, width: 180 }} />
      <input value={qtd} onChange={e => setQtd(e.target.value)} inputMode="decimal" title={tipo === 'mao_obra' ? 'Horas' : 'Quantidade'} placeholder={tipo === 'mao_obra' ? 'horas' : 'qtd'} style={{ ...inp, width: 70 }} />
      <input value={preco} onChange={e => setPreco(e.target.value)} inputMode="decimal" placeholder={tipo === 'mao_obra' ? '€/hora' : 'preço € /un'} style={{ ...inp, width: 95 }} />
      <input value={custo} onChange={e => setCusto(e.target.value)} inputMode="decimal" placeholder="custo € (opc.)" title="O que te custa (ex.: portes pagos à transportadora)" style={{ ...inp, width: 105 }} />
      <button style={btn()} onClick={guardar}>Adicionar</button>
      {msg && <span style={{ fontSize: 12, color: '#f87171' }}>{msg}</span>}
    </div>
  );
}

// ─── Peça a encomendar (ainda não comprada) ─────────────────────────────────
function NovaAEncomendar({ pedidoId, artigos, ordem, precoPeca, onDone }: {
  pedidoId: string; artigos: Artigo[]; ordem: number;
  precoPeca: (artigoId: string | null, custo: number | null) => number; onDone: () => void;
}) {
  const [f, setF] = useState({ descricao: '', artigo: '', fornecedor: '', link: '', qtd: '1', custo: '', portes: '', preco: '' });
  const [fornecedores, setFornecedores] = useState<{ id: string; nome: string }[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.from('prod_fornecedores').select('id, nome').eq('ativo', true).order('nome').then(({ data }) => setFornecedores((data ?? []) as any));
  }, []);
  const set = (k: keyof typeof f, v: string) => setF(x => ({ ...x, [k]: v }));
  const a = artigos.find(x => x.id === f.artigo);
  const q = num(f.qtd), c = num(f.custo), pt = f.portes.trim() ? num(f.portes) : 0;
  const custoUnitTotal = q && c != null ? (c * 100) + ((pt ?? 0) * 100) / q : null;   // cêntimos, com portes repartidos
  const sugerido = custoUnitTotal != null ? precoPeca(f.artigo || null, custoUnitTotal) : null;

  function escolherArtigo(id: string) {
    const art = artigos.find(x => x.id === id);
    setF(x => ({
      ...x, artigo: id, descricao: x.descricao || (art ? [art.nome, art.cor].filter(Boolean).join(' ') : ''),
      fornecedor: x.fornecedor || art?.fornecedor || '', link: x.link || art?.link_compra || '',
      custo: x.custo || (art?.custo_ultima_compra_cents != null ? (Number(art.custo_ultima_compra_cents) / 100).toFixed(2).replace('.', ',') : ''),
    }));
  }

  async function guardar() {
    const preco = f.preco.trim() ? num(f.preco) : sugerido != null ? sugerido / 100 : null;
    if (!f.descricao.trim() || !q || q <= 0 || c == null || preco == null) { setMsg('Indica a peça, a quantidade e o custo por unidade.'); return; }
    setBusy(true); setMsg('');
    const forn = fornecedores.find(x => x.nome.toLowerCase() === f.fornecedor.trim().toLowerCase());
    const { error } = await supabase.from('prod_orcamento_linhas').insert({
      pedido_id: pedidoId, tipo: 'peca', origem: 'a_encomendar', descricao: f.descricao.trim(), artigo_id: f.artigo || null,
      fornecedor: forn?.nome ?? (f.fornecedor.trim() || null), fornecedor_id: forn?.id ?? null, link_compra: f.link.trim() || null,
      quantidade: q, custo_unit_cents: Math.round(c * 100), portes_cents: pt ? Math.round(pt * 100) : null,
      preco_unit_cents: Math.round(preco * 100), ordem,
    });
    setBusy(false);
    if (error) setMsg('Erro: ' + error.message); else onDone();
  }

  const lab: React.CSSProperties = { fontSize: 10, color: '#8a96aa', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: 3 };
  const campo = (label: string, el: React.ReactNode, w: number) => <div style={{ width: w }}><span style={lab}>{label}</span>{el}</div>;
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', padding: 10, background: 'rgba(244,114,182,0.06)', border: '1px solid rgba(244,114,182,0.25)', borderRadius: 10, marginBottom: 12 }}>
      {campo('Artigo do inventário (opcional)', (
        <select value={f.artigo} onChange={e => escolherArtigo(e.target.value)} style={inp}>
          <option value="">— peça nova / sem stock —</option>
          {[...artigos].sort((x, y) => x.nome.localeCompare(y.nome)).map(x => <option key={x.id} value={x.id}>{x.nome}{x.cor ? ` ${x.cor}` : ''}</option>)}
        </select>
      ), 200)}
      {campo('Peça', <input value={f.descricao} onChange={e => set('descricao', e.target.value)} placeholder="ex.: Hotend completo" style={inp} />, 190)}
      {campo('Fornecedor', <>
        <input value={f.fornecedor} onChange={e => set('fornecedor', e.target.value)} list="orc-fornecedores" placeholder="ex.: RepRap PT" style={inp} />
        <datalist id="orc-fornecedores">{fornecedores.map(x => <option key={x.id} value={x.nome} />)}</datalist>
      </>, 150)}
      {campo('Link (opcional)', <input value={f.link} onChange={e => set('link', e.target.value)} placeholder="https://…" style={inp} />, 170)}
      {campo('Qtd', <input value={f.qtd} onChange={e => set('qtd', e.target.value)} inputMode="decimal" style={inp} />, 55)}
      {campo('Custo €/un c/ IVA', <input value={f.custo} onChange={e => set('custo', e.target.value)} inputMode="decimal" style={inp} />, 105)}
      {campo('Portes previstos €', <input value={f.portes} onChange={e => set('portes', e.target.value)} inputMode="decimal" placeholder="0" style={inp} />, 105)}
      {campo('Preço €/un ao cliente', <input value={f.preco} onChange={e => set('preco', e.target.value)} inputMode="decimal"
        placeholder={sugerido != null ? `regra: ${(sugerido / 100).toFixed(2).replace('.', ',')}` : ''} style={inp} />, 120)}
      <button style={btn('#db2777')} disabled={busy} onClick={guardar}>{busy ? '…' : 'Adicionar'}</button>
      {msg && <span style={{ fontSize: 12, color: '#f87171', width: '100%' }}>{msg}</span>}
    </div>
  );
}
