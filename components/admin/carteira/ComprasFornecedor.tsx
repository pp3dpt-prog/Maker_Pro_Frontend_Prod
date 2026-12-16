'use client';

// 🚚 Compras e pedidos a fornecedores — várias linhas (artigo, quantidade, total pago c/ IVA).
// • Compra: já está em casa → entra logo no stock.
// • Pedido: encomendado, fica "a aguardar"; as reparações ligadas passam a "a aguardar peças".
// Ao receber: cada linha com artigo entra no stock (portes repartidos pelo valor, custo médio
// ponderado atualizado); linhas ligadas a uma reparação saem logo para ela (custo na reparação);
// linhas sem artigo ficam como despesa. Pago / fatura propagam-se às despesas e movimentos.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { s, eur } from '@/app/admin/loja/_ui';
import { apagarEncomendaFornecedor } from '@/lib/admin/apagar';
import { CATEGORIAS_ARTIGO, CATEGORIAS_DESPESA, catLabel, carregarPedidosRef, nomePedido, fmtQtd, paraCents, paraNum, type Artigo, type FaturaEstado, type PedidoRef } from './dados';
import { confirmar, avisar } from '@/lib/admin/dialogo';

type Linha = { id?: string; artigo_id: string | null; descricao: string | null; categoria: string | null; quantidade: number; total_cents: number; ordem: number; pedido_id: string | null };
type Encomenda = {
  id: string; fornecedor: string; referencia: string | null; data: string; estado: 'por_encomendar' | 'encomendada' | 'recebida' | 'cancelada';
  recebida_em: string | null; portes_cents: number; pago: boolean; pago_em: string | null;
  fatura_estado: FaturaEstado; fatura_numero: string | null; notas: string | null; created_at: string;
  prod_inv_encomenda_linhas: Linha[];
};

const ESTADO: Record<string, [string, string]> = {
  por_encomendar: ['🔔 Por encomendar', '#f472b6'],
  encomendada: ['🕒 Pedido · a aguardar', '#fbbf24'],
  recebida: ['✅ Recebida', '#34d399'],
  cancelada: ['✖ Cancelada', '#94a3b8'],
};
const UNIDADES = ['un', 'g', 'kg', 'rolo', 'ml', 'L', 'pack'];
const hoje = () => new Date().toISOString().slice(0, 10);
const totalEnc = (e: Encomenda) => e.prod_inv_encomenda_linhas.reduce((a, l) => a + l.total_cents, 0) + (e.portes_cents || 0);

export default function ComprasFornecedor({ artigos, onChange }: { artigos: Artigo[]; onChange: () => void }) {
  const [lista, setLista] = useState<Encomenda[]>([]);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState<'abertas' | 'todas'>('abertas');
  const [aberta, setAberta] = useState<string | null>(null);
  const [nova0, setNova0] = useState<'' | 'compra' | 'pedido'>('');
  const nova = nova0, setNovaModo = setNova0;
  const [base, setBase] = useState<string[]>([]);
  const [pedidos, setPedidos] = useState<PedidoRef[]>([]);
  useEffect(() => {
    supabase.from('prod_fornecedores').select('nome').eq('ativo', true).order('nome')
      .then(({ data }) => setBase((data ?? []).map((f: { nome: string }) => f.nome)));
    carregarPedidosRef(true).then(setPedidos);
  }, []);

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('prod_inv_encomendas')
      .select('*, prod_inv_encomenda_linhas(*)').order('data', { ascending: false }).limit(300);
    if (error) setErro(error.message); else { setLista((data ?? []) as Encomenda[]); setErro(''); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const recarregar = () => { carregar(); onChange(); };

  const vis = lista.filter(e => filtro === 'todas' || e.estado === 'por_encomendar' || e.estado === 'encomendada' || (e.estado !== 'cancelada' && !e.pago))
    .sort((a, b) => Number(b.estado === 'por_encomendar') - Number(a.estado === 'por_encomendar'));
  const porEncomendar = lista.filter(e => e.estado === 'por_encomendar');
  const porReceber = lista.filter(e => e.estado === 'encomendada');
  const porPagar = lista.filter(e => e.estado !== 'cancelada' && e.estado !== 'por_encomendar' && !e.pago);

  return (
    <>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <select value={filtro} onChange={e => setFiltro(e.target.value as any)} style={{ ...s.input, width: 'auto', padding: '8px 12px' }}>
          <option value="abertas">Por receber ou por pagar</option>
          <option value="todas">Todas</option>
        </select>
        <span style={{ fontSize: 13, color: '#8a96aa' }}>
          {porReceber.length} por receber · {porPagar.length} por pagar ({eur(porPagar.reduce((a, e) => a + totalEnc(e), 0))})
        </span>
        <div style={{ flex: 1 }} />
        {nova ? <button style={s.btnGhost} onClick={() => setNovaModo('')}>Fechar</button> : <>
          <button style={s.btn} onClick={() => setNovaModo('compra')} title="Já tens as peças/material: entra logo no stock">🛒 Nova compra</button>
          <button style={{ ...s.btn, background: '#b45309' }} onClick={() => setNovaModo('pedido')} title="Encomendado, ainda não chegou: fica a aguardar">📦 Novo pedido</button>
        </>}
      </div>

      {porEncomendar.length > 0 && (
        <div style={{ ...s.card, padding: '12px 16px', marginBottom: 16, borderColor: 'rgba(244,114,182,0.5)', background: 'rgba(244,114,182,0.08)' }}>
          <b style={{ color: '#f472b6' }}>🔔 {porEncomendar.length} pedido(s) a fornecedor por fazer</b>
          <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 4 }}>
            Criados por orçamentos aceites: {porEncomendar.map(e => e.fornecedor).join(', ')}. Abre cada um, confirma preços e, depois de encomendares, carrega em “Já encomendei”.
          </div>
        </div>
      )}
      {erro && <p style={{ color: '#f87171', fontSize: 13 }}>Erro: {erro}</p>}
      {nova && <FormEncomenda key={nova} modoInicial={nova} artigos={artigos} pedidos={pedidos} fornecedores={[...new Set([...base, ...artigos.map(a => a.fornecedor), ...lista.map(e => e.fornecedor)].filter(Boolean) as string[])]} onDone={() => { setNovaModo(''); recarregar(); }} />}

      {vis.length === 0 ? (
        <div style={{ ...s.card, color: '#8a96aa', fontSize: 14 }}>
          {lista.length === 0 ? 'Ainda não registaste compras. “Nova compra” para o que já tens em casa (entra logo no stock); “Novo pedido” para o que encomendaste e ainda não chegou (marca como recebido quando chegar).' : 'Nada por receber nem por pagar.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {vis.map(e => (
            <div key={e.id} style={{ ...s.card, padding: 16, borderColor: e.estado === 'por_encomendar' ? 'rgba(244,114,182,0.5)' : e.estado === 'encomendada' ? 'rgba(251,191,36,0.35)' : '#1e293b' }}>
              <div onClick={() => setAberta(aberta === e.id ? null : e.id)}
                style={{ display: 'grid', gridTemplateColumns: '1fr 140px 120px 110px 120px 20px', gap: 12, alignItems: 'center', cursor: 'pointer' }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{e.fornecedor}{e.referencia && <span style={{ color: '#8a96aa', fontWeight: 400 }}> · {e.referencia}</span>}</div>
                  <div style={{ fontSize: 12, color: '#8a96aa' }}>
                    {new Date(e.data).toLocaleDateString('pt-PT')} · {e.prod_inv_encomenda_linhas.length} linha(s)
                    {(() => { const refs = [...new Set(e.prod_inv_encomenda_linhas.map(l => l.pedido_id).filter(Boolean))].map(id => pedidos.find(p => p.id === id)?.referencia).filter(Boolean); return refs.length ? ` · 🔧 ${refs.join(', ')}` : ''; })()}
                    {e.recebida_em && ` · recebida ${new Date(e.recebida_em).toLocaleDateString('pt-PT')}`}
                  </div>
                </div>
                <span style={s.badge(`${ESTADO[e.estado][1]}22`, ESTADO[e.estado][1])}>{ESTADO[e.estado][0]}</span>
                <strong>{eur(totalEnc(e))}</strong>
                <span style={{ fontSize: 12, color: e.pago ? '#34d399' : '#f87171' }}>{e.pago ? 'Paga' : 'Por pagar'}</span>
                <span style={{ fontSize: 12, color: e.fatura_estado === 'emitida' ? '#34d399' : '#fbbf24' }}>
                  {e.fatura_estado === 'emitida' ? `Fatura ${e.fatura_numero ?? ''}` : e.fatura_estado === 'sem_fatura' ? 'Sem fatura' : 'Falta fatura'}
                </span>
                <span style={{ color: '#8a96aa' }}>{aberta === e.id ? '▴' : '▾'}</span>
              </div>
              {aberta === e.id && <Detalhe enc={e} artigos={artigos} pedidos={pedidos} onChange={recarregar} />}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ─── Detalhe: linhas + ações ────────────────────────────────────────────────
function Detalhe({ enc, artigos, pedidos, onChange }: { enc: Encomenda; artigos: Artigo[]; pedidos: PedidoRef[]; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [dataRec, setDataRec] = useState(hoje());
  const [faturaNum, setFaturaNum] = useState(enc.fatura_numero ?? '');
  const [editar, setEditar] = useState(false);
  const porId = useMemo(() => Object.fromEntries(artigos.map(a => [a.id, a])), [artigos]);

  async function correr(fn: () => PromiseLike<any>, ok: string) {
    setBusy(true); setMsg('');
    const r = await fn();
    setBusy(false);
    if (r?.error) setMsg('Erro: ' + r.error.message); else { setMsg(ok); onChange(); }
  }

  // Pago / fatura → encomenda + despesas e movimentos já criados
  async function atualizarFinanceiro(patch: { pago?: boolean; fatura_estado?: FaturaEstado; fatura_numero?: string | null }) {
    const p: Record<string, unknown> = { ...patch };
    if (patch.pago !== undefined) p.pago_em = patch.pago ? hoje() : null;
    await correr(async () => {
      const r = await supabase.from('prod_inv_encomendas').update(p).eq('id', enc.id);
      if (r.error) return r;
      const mov: Record<string, unknown> = {};
      const cart: Record<string, unknown> = {};
      if (patch.pago !== undefined) { mov.pago = patch.pago; mov.pago_em = p.pago_em; cart.recebido = patch.pago; cart.recebido_em = p.pago_em; }
      if (patch.fatura_estado) { mov.fatura_estado = patch.fatura_estado; cart.fatura_estado = patch.fatura_estado; }
      if (patch.fatura_numero !== undefined) { mov.fatura_numero = patch.fatura_numero; cart.fatura_numero = patch.fatura_numero; }
      await supabase.from('prod_inv_movimentos').update(mov).eq('fornecedor_encomenda_id', enc.id);
      return supabase.from('prod_carteira').update(cart).eq('fornecedor_encomenda_id', enc.id);
    }, '✓ Atualizado');
  }

  const [refForn, setRefForn] = useState(enc.referencia ?? '');
  if (editar && (enc.estado === 'encomendada' || enc.estado === 'por_encomendar')) {
    return <div style={{ marginTop: 14 }}><FormEncomenda modoInicial="pedido" artigos={artigos} pedidos={pedidos} fornecedores={[]} existente={enc} onDone={() => { setEditar(false); onChange(); }} /></div>;
  }

  return (
    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #1e293b' }}>
      <table style={{ ...s.table, marginBottom: 12 }}>
        <tbody>
          {[...enc.prod_inv_encomenda_linhas].sort((a, b) => a.ordem - b.ordem).map((l, i) => {
            const a = l.artigo_id ? porId[l.artigo_id] : null;
            return (
              <tr key={l.id ?? i}>
                <td style={{ ...s.td, padding: '6px 10px' }}>
                  {a ? <>🧵 {a.nome}{a.cor ? ` ${a.cor}` : ''}</> : <>🧾 {l.descricao || 'Despesa'} <span style={{ color: '#8a96aa' }}>({l.categoria ?? 'outro'}, sem stock)</span></>}
                  {a && l.descricao && <span style={{ color: '#8a96aa' }}> · {l.descricao}</span>}
                  {l.pedido_id && (() => { const p = pedidos.find(x => x.id === l.pedido_id); return <> · <a href={`/admin/pedidos/${l.pedido_id}`} style={{ color: '#60a5fa' }}>🔧 {p ? nomePedido(p) : 'reparação'}</a></>; })()}
                </td>
                <td style={{ ...s.td, padding: '6px 10px', textAlign: 'right' }}>{fmtQtd(l.quantidade)} {a?.unidade ?? ''}</td>
                <td style={{ ...s.td, padding: '6px 10px', textAlign: 'right' }}>{eur(l.total_cents)}</td>
                <td style={{ ...s.td, padding: '6px 10px', textAlign: 'right', color: '#8a96aa', fontSize: 12 }}>
                  {l.quantidade > 0 && `${(l.total_cents / 100 / l.quantidade).toLocaleString('pt-PT', { maximumFractionDigits: 4 })} €/${a?.unidade ?? 'un'}`}
                </td>
              </tr>
            );
          })}
          {enc.portes_cents > 0 && (
            <tr><td style={{ ...s.td, padding: '6px 10px', color: '#8a96aa' }}>Portes / taxas (repartidos pelas linhas, pelo valor, ao receber)</td><td /><td style={{ ...s.td, padding: '6px 10px', textAlign: 'right' }}>{eur(enc.portes_cents)}</td><td /></tr>
          )}
        </tbody>
      </table>
      {enc.notas && <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 12px' }}>📝 {enc.notas}</p>}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {enc.estado === 'por_encomendar' && (
          <>
            <div><label style={s.label}>Data da encomenda</label><input type="date" value={dataRec} onChange={e => setDataRec(e.target.value)} style={{ ...s.input, width: 160 }} /></div>
            <div><label style={s.label}>Nº encomenda no fornecedor</label><input value={refForn} onChange={e => setRefForn(e.target.value)} placeholder="opcional" style={{ ...s.input, width: 170 }} /></div>
            <button style={{ ...s.btn, background: '#b45309' }} disabled={busy}
              onClick={() => correr(() => supabase.rpc('confirmar_encomenda_fornecedor', { p_id: enc.id, p_data: dataRec, p_referencia: refForn }), '✓ Encomendado — a reparação passa a “a aguardar peças”')}>
              📦 Já encomendei
            </button>
            <button style={{ ...s.btn, background: '#15803d' }} disabled={busy} title="Compraste numa loja e já tens as peças: entra logo no stock"
              onClick={() => correr(async () => {
                const r1 = await supabase.rpc('confirmar_encomenda_fornecedor', { p_id: enc.id, p_data: dataRec, p_referencia: refForn });
                if (r1.error) return r1;
                return supabase.rpc('receber_encomenda_fornecedor', { p_id: enc.id, p_data: dataRec });
              }, '✓ Comprado e recebido — stock e reparação atualizados')}>
              🛒 Já comprei e tenho cá
            </button>
            <button style={s.btnGhost} onClick={() => setEditar(true)}>Editar</button>
            <button style={s.btnDanger} disabled={busy}
              onClick={async () => { if (await confirmar('Cancelar este pedido por encomendar?')) correr(() => supabase.from('prod_inv_encomendas').update({ estado: 'cancelada' }).eq('id', enc.id), '✓ Cancelado'); }}>
              Cancelar
            </button>
          </>
        )}
        {enc.estado === 'encomendada' && (
          <>
            <div><label style={s.label}>Data de receção</label><input type="date" value={dataRec} onChange={e => setDataRec(e.target.value)} style={{ ...s.input, width: 160 }} /></div>
            <button style={{ ...s.btn, background: '#15803d' }} disabled={busy}
              onClick={() => correr(() => supabase.rpc('receber_encomenda_fornecedor', { p_id: enc.id, p_data: dataRec }), '✓ Recebida — stock e despesas atualizados')}>
              ✅ Chegou — dar entrada no stock
            </button>
            <button style={s.btnGhost} onClick={() => setEditar(true)}>Editar</button>
            <button style={s.btnDanger} disabled={busy}
              onClick={async () => { if (await confirmar('Cancelar esta encomenda?')) correr(() => supabase.from('prod_inv_encomendas').update({ estado: 'cancelada' }).eq('id', enc.id), '✓ Cancelada'); }}>
              Cancelar
            </button>
          </>
        )}
        {enc.estado === 'recebida' && (
          <button style={s.btnGhost} disabled={busy}
            onClick={async () => { if (await confirmar('Anular a receção? O stock e as despesas criadas são retirados e a encomenda volta a "encomendada".')) correr(() => supabase.rpc('anular_rececao_fornecedor', { p_id: enc.id }), '✓ Receção anulada'); }}>
            ↩ Anular receção
          </button>
        )}
        {enc.estado === 'cancelada' && (
          <button style={s.btnGhost} disabled={busy}
            onClick={() => correr(() => supabase.from('prod_inv_encomendas').update({ estado: 'encomendada' }).eq('id', enc.id), '✓ Reaberta')}>
            Reabrir
          </button>
        )}

        <button style={s.btnDanger} disabled={busy} onClick={async () => { if (await apagarEncomendaFornecedor(enc)) onChange(); }}>🗑 Apagar</button>
        {enc.estado !== 'cancelada' && (
          <>
            <div style={{ width: 1, alignSelf: 'stretch', background: '#1e293b', margin: '0 4px' }} />
            <label style={{ fontSize: 13, color: '#cbd5e1', display: 'flex', gap: 6, alignItems: 'center', paddingBottom: 10 }}>
              <input type="checkbox" checked={enc.pago} disabled={busy} onChange={e => atualizarFinanceiro({ pago: e.target.checked })} /> Paga
            </label>
            <div>
              <label style={s.label}>Fatura</label>
              <select value={enc.fatura_estado} disabled={busy} onChange={e => atualizarFinanceiro({ fatura_estado: e.target.value as FaturaEstado })} style={{ ...s.input, width: 150 }}>
                <option value="por_faturar">Falta pedir</option>
                <option value="emitida">Tenho fatura</option>
                <option value="sem_fatura">Sem fatura</option>
              </select>
            </div>
            <div>
              <label style={s.label}>Nº fatura</label>
              <input value={faturaNum} onChange={e => setFaturaNum(e.target.value)} onBlur={() => faturaNum !== (enc.fatura_numero ?? '') && atualizarFinanceiro({ fatura_numero: faturaNum || null })} style={{ ...s.input, width: 150 }} />
            </div>
          </>
        )}
      </div>
      {msg && <p style={{ margin: '10px 0 0', fontSize: 13, color: msg.startsWith('✓') ? '#34d399' : '#f87171' }}>{msg}</p>}
    </div>
  );
}

// ─── Criar / editar encomenda ───────────────────────────────────────────────
type LinhaForm = { id?: string; artigo: string; descricao: string; categoria: string; quantidade: string; total: string;
  novoNome: string; novaCategoria: string; novaUnidade: string; pedido: string };
const LINHA_VAZIA: LinhaForm = { artigo: '', descricao: '', categoria: 'outro', quantidade: '', total: '', novoNome: '', novaCategoria: 'peca_reparacao', novaUnidade: 'un', pedido: '' };

function FormEncomenda({ artigos, pedidos, fornecedores, existente, modoInicial, onDone }: {
  artigos: Artigo[]; pedidos: PedidoRef[]; fornecedores: string[]; existente?: Encomenda; modoInicial: 'compra' | 'pedido'; onDone: () => void;
}) {
  const [modo, setModo] = useState<'compra' | 'pedido'>(existente ? 'pedido' : modoInicial);
  const ativos = pedidos.filter(p => ['pendente_orcamento', 'orcamento_enviado', 'aceite', 'aguardar_pecas', 'em_producao'].includes(p.estado)
    || existente?.prod_inv_encomenda_linhas.some(l => l.pedido_id === p.id));
  const [f, setF] = useState({
    fornecedor: existente?.fornecedor ?? '', referencia: existente?.referencia ?? '', data: existente?.data ?? hoje(),
    portes: existente?.portes_cents ? String(existente.portes_cents / 100) : '', notas: existente?.notas ?? '',
    pago: existente?.pago ?? false, fatura_estado: (existente?.fatura_estado ?? 'por_faturar') as FaturaEstado, fatura_numero: existente?.fatura_numero ?? '',
  });
  const [linhas, setLinhas] = useState<LinhaForm[]>(existente
    ? [...existente.prod_inv_encomenda_linhas].sort((a, b) => a.ordem - b.ordem).map(l => ({
        ...LINHA_VAZIA, id: l.id, artigo: l.artigo_id ?? '__despesa', descricao: l.descricao ?? '', categoria: l.categoria ?? 'outro',
        quantidade: String(l.quantidade), total: String(l.total_cents / 100), pedido: l.pedido_id ?? '',
      }))
    : [{ ...LINHA_VAZIA }]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const setL = (i: number, k: keyof LinhaForm, v: string) => setLinhas(ls => ls.map((l, j) => j === i ? { ...l, [k]: v } : l));
  const artAtivos = artigos.filter(a => a.ativo).sort((a, b) => a.nome.localeCompare(b.nome));
  const total = linhas.reduce((a, l) => a + (paraCents(l.total) ?? 0), 0) + (paraCents(f.portes) ?? 0);

  async function guardar() {
    if (!f.fornecedor.trim()) { setMsg('Indica o fornecedor.'); return; }
    const validas = linhas.filter(l => l.artigo || l.total || l.quantidade);
    if (!validas.length) { setMsg('Acrescenta pelo menos uma linha.'); return; }
    for (const l of validas) {
      if (!l.artigo) { setMsg('Escolhe o artigo (ou "despesa sem stock") em todas as linhas.'); return; }
      if (l.artigo === '__novo' && !l.novoNome.trim()) { setMsg('Indica o nome do artigo novo.'); return; }
      if (!(paraNum(l.quantidade) && paraNum(l.quantidade)! > 0)) { setMsg('Quantidade em falta numa linha.'); return; }
      if (paraCents(l.total) == null) { setMsg('Total (€) em falta numa linha.'); return; }
    }
    setBusy(true); setMsg('');

    // Artigos novos criados na hora
    const ids: (string | null)[] = [];
    for (const l of validas) {
      if (l.artigo === '__novo') {
        const { data, error } = await supabase.from('prod_inv_artigos')
          .insert({ nome: l.novoNome.trim(), categoria: l.novaCategoria, unidade: l.novaUnidade, fornecedor: f.fornecedor.trim(), stock_minimo: 0 })
          .select('id').single();
        if (error || !data) { setBusy(false); setMsg('Erro a criar artigo: ' + (error?.message ?? '')); return; }
        ids.push(data.id);
      } else ids.push(l.artigo === '__despesa' ? null : l.artigo);
    }

    const dados = {
      fornecedor: f.fornecedor.trim(), referencia: f.referencia.trim() || null, data: f.data,
      portes_cents: paraCents(f.portes) ?? 0, notas: f.notas.trim() || null,
      pago: f.pago, pago_em: f.pago ? hoje() : null, fatura_estado: f.fatura_estado, fatura_numero: f.fatura_numero.trim() || null,
    };
    let encId = existente?.id;
    if (encId) {
      const { error } = await supabase.from('prod_inv_encomendas').update(dados).eq('id', encId);
      if (error) { setBusy(false); setMsg('Erro: ' + error.message); return; }
    } else {
      const { data, error } = await supabase.from('prod_inv_encomendas').insert(dados).select('id').single();
      if (error || !data) { setBusy(false); setMsg('Erro: ' + (error?.message ?? '')); return; }
      encId = data.id;
    }
    // Linhas existentes são atualizadas no sítio (mantêm o id, que as contas dos orçamentos usam);
    // as removidas apagam-se e as novas inserem-se.
    const linhaDados = (l: LinhaForm, i: number) => ({
      encomenda_id: encId, artigo_id: ids[i], descricao: l.descricao.trim() || null,
      categoria: ids[i] ? null : l.categoria, quantidade: paraNum(l.quantidade), total_cents: paraCents(l.total), ordem: i,
      pedido_id: l.pedido || null,
    });
    let lErr: { message: string } | null = null;
    if (existente) {
      const manter = validas.map(l => l.id).filter(Boolean) as string[];
      const apagar = existente.prod_inv_encomenda_linhas.map(l => l.id).filter((id): id is string => !!id && !manter.includes(id));
      if (apagar.length) lErr = (await supabase.from('prod_inv_encomenda_linhas').delete().in('id', apagar)).error;
      for (const [i, l] of validas.entries()) {
        if (lErr) break;
        lErr = l.id
          ? (await supabase.from('prod_inv_encomenda_linhas').update(linhaDados(l, i)).eq('id', l.id)).error
          : (await supabase.from('prod_inv_encomenda_linhas').insert(linhaDados(l, i))).error;
      }
    } else {
      lErr = (await supabase.from('prod_inv_encomenda_linhas').insert(validas.map(linhaDados))).error;
    }
    if (lErr) { setBusy(false); setMsg('Erro nas linhas: ' + lErr.message); return; }
    // Compra: já está em casa → dá entrada no stock agora. Pedido: reparações ligadas → a aguardar peças.
    const r = modo === 'compra' && !existente
      ? await supabase.rpc('receber_encomenda_fornecedor', { p_id: encId, p_data: f.data })
      : await supabase.rpc('marcar_aguardar_pecas', { p_encomenda: encId });
    setBusy(false);
    if (r.error) setMsg('Guardado, mas: ' + r.error.message); else onDone();
  }

  const c = (label: string, el: React.ReactNode, w: number | string = 150) => <div style={{ width: w }}><label style={s.label}>{label}</label>{el}</div>;

  return (
    <div style={{ ...s.card, padding: 18, marginBottom: 16, borderColor: modo === 'compra' ? 'rgba(29,78,216,0.5)' : 'rgba(180,83,9,0.5)' }}>
      {!existente && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
          {(['compra', 'pedido'] as const).map(m => (
            <button key={m} onClick={() => setModo(m)} style={{ ...(modo === m ? s.btn : s.btnGhost), ...(modo === m && m === 'pedido' ? { background: '#b45309' } : {}) }}>
              {m === 'compra' ? '🛒 Compra (já recebida)' : '📦 Pedido (a aguardar)'}
            </button>
          ))}
          <span style={{ fontSize: 12, color: '#8a96aa' }}>
            {modo === 'compra' ? 'Entra já no stock com o custo (portes incluídos). As linhas ligadas a uma reparação saem logo para ela.'
              : 'Fica a aguardar. As reparações ligadas passam a “a aguardar peças”; quando chegar, carrega em “Chegou”.'}
          </span>
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginBottom: 14 }}>
        {c('Fornecedor', <>
          <input list="fornecedores-inv" value={f.fornecedor} onChange={e => setF({ ...f, fornecedor: e.target.value })} style={s.input} />
          <datalist id="fornecedores-inv">{fornecedores.map(x => <option key={x} value={x} />)}</datalist>
        </>, 200)}
        {c('Nº / referência', <input value={f.referencia} onChange={e => setF({ ...f, referencia: e.target.value })} style={s.input} />, 150)}
        {c(modo === 'compra' && !existente ? 'Data da compra' : 'Data do pedido', <input type="date" value={f.data} onChange={e => setF({ ...f, data: e.target.value })} style={s.input} />, 150)}
        {c('Portes / taxas (€)', <input value={f.portes} inputMode="decimal" onChange={e => setF({ ...f, portes: e.target.value })} style={s.input} />, 110)}
        {c('Fatura', <select value={f.fatura_estado} onChange={e => setF({ ...f, fatura_estado: e.target.value as FaturaEstado })} style={s.input}>
          <option value="por_faturar">Falta pedir</option><option value="emitida">Tenho fatura</option><option value="sem_fatura">Sem fatura</option>
        </select>, 140)}
        {f.fatura_estado === 'emitida' && c('Nº fatura', <input value={f.fatura_numero} onChange={e => setF({ ...f, fatura_numero: e.target.value })} style={s.input} />, 130)}
        <label style={{ fontSize: 13, color: '#cbd5e1', display: 'flex', gap: 6, alignItems: 'center', paddingBottom: 10 }}>
          <input type="checkbox" checked={f.pago} onChange={e => setF({ ...f, pago: e.target.checked })} /> Já paga
        </label>
      </div>

      <label style={s.label}>Linhas</label>
      {linhas.map((l, i) => {
        const art = artigos.find(a => a.id === l.artigo);
        const un = l.artigo === '__novo' ? l.novaUnidade : art?.unidade ?? 'un';
        return (
          <div key={i} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', padding: 10, background: '#0a1120', borderRadius: 10, marginBottom: 8 }}>
            {c('Artigo', <select value={l.artigo} onChange={e => setL(i, 'artigo', e.target.value)} style={s.input}>
              <option value="">— escolher —</option>
              <option value="__novo">➕ Artigo novo…</option>
              <option value="__despesa">🧾 Despesa sem stock (ferramenta, serviço…)</option>
              {artAtivos.map(a => <option key={a.id} value={a.id}>{a.nome}{a.cor ? ` ${a.cor}` : ''}{a.marca ? ` (${a.marca})` : ''}</option>)}
            </select>, 260)}
            {l.artigo === '__novo' && <>
              {c('Nome do artigo', <input value={l.novoNome} onChange={e => setL(i, 'novoNome', e.target.value)} style={s.input} placeholder="ex.: PLA Matte Branco" />, 190)}
              {c('Categoria', <select value={l.novaCategoria} onChange={e => setL(i, 'novaCategoria', e.target.value)} style={s.input}>{CATEGORIAS_ARTIGO.map(x => <option key={x} value={x}>{catLabel(x)}</option>)}</select>, 150)}
              {c('Unidade', <select value={l.novaUnidade} onChange={e => setL(i, 'novaUnidade', e.target.value)} style={s.input}>{UNIDADES.map(x => <option key={x}>{x}</option>)}</select>, 80)}
            </>}
            {l.artigo === '__despesa' && c('Categoria', <select value={l.categoria} onChange={e => setL(i, 'categoria', e.target.value)} style={s.input}>{CATEGORIAS_DESPESA.map(x => <option key={x}>{x}</option>)}</select>, 130)}
            {c(l.artigo === '__despesa' ? 'Descrição' : 'Nota', <input value={l.descricao} onChange={e => setL(i, 'descricao', e.target.value)} style={s.input} />, 170)}
            {c(`Quantidade (${un})`, <input value={l.quantidade} inputMode="decimal" onChange={e => setL(i, 'quantidade', e.target.value)} style={s.input} />, 120)}
            {c('Total pago (€ c/ IVA)', <input value={l.total} inputMode="decimal" onChange={e => setL(i, 'total', e.target.value)} style={s.input} />, 140)}
            {c('Para reparação / orçamento', <select value={l.pedido} onChange={e => setL(i, 'pedido', e.target.value)} style={s.input}>
              <option value="">— stock geral —</option>
              {ativos.map(p => <option key={p.id} value={p.id}>{nomePedido(p)}</option>)}
            </select>, 260)}
            {paraNum(l.quantidade) && paraCents(l.total) != null && (
              <span style={{ fontSize: 12, color: '#8a96aa', paddingBottom: 12 }}>
                ≈ {((paraCents(l.total)! / 100) / paraNum(l.quantidade)!).toLocaleString('pt-PT', { maximumFractionDigits: 4 })} €/{un} sem portes
              </span>
            )}
            <button style={{ ...s.btnDanger, marginBottom: 2 }} onClick={() => setLinhas(ls => ls.length > 1 ? ls.filter((_, j) => j !== i) : [{ ...LINHA_VAZIA }])}>✕</button>
          </div>
        );
      })}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
        <button style={s.btnGhost} onClick={() => setLinhas(ls => [...ls, { ...LINHA_VAZIA }])}>+ Linha</button>
        <input value={f.notas} onChange={e => setF({ ...f, notas: e.target.value })} placeholder="Notas (opcional)" style={{ ...s.input, width: 260 }} />
        <div style={{ flex: 1 }} />
        <strong style={{ fontSize: 15 }}>Total {eur(total)}</strong>
        <button style={{ ...s.btn, ...(modo === 'pedido' && !existente ? { background: '#b45309' } : {}) }} disabled={busy} onClick={guardar}>
          {busy ? '…' : existente ? 'Guardar' : modo === 'compra' ? 'Registar compra (entra no stock)' : 'Registar pedido'}
        </button>
      </div>
      {msg && <p style={{ margin: '10px 0 0', fontSize: 13, color: '#f87171' }}>{msg}</p>}
    </div>
  );
}
