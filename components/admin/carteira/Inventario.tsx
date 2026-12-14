'use client';

// 🧵 Inventário — filamentos, tintas e outros materiais.
// Stock = compras + ajustes − (vendas + uso próprio + produção + perdas).
// Cada artigo tem mínimo (vermelho: encomendar já) e "avisar a partir de" (amarelo: a acabar).
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { s, eur } from '@/app/admin/loja/_ui';
import { slugify } from '@/lib/loja';
import { confirmar, avisar } from '@/lib/admin/dialogo';
import {
  CATEGORIAS_ARTIGO, TIPO_MOV_LABEL, fmtQtd, paraCents, paraNum, nivelStock, avisoDe,
  type Artigo, type Movimento, type FaturaEstado, type NivelStock,
} from './dados';

const UNIDADES = ['g', 'kg', 'rolo', 'ml', 'L', 'un'];
const NIVEL: Record<NivelStock, [string, string]> = {
  repor: ['🔴 Encomendar', '#f87171'],
  aviso: ['🟡 A acabar', '#fbbf24'],
  ok: ['🟢 OK', '#34d399'],
};

const eurUnit = (cents: number | null) => cents == null ? '—'
  : (Number(cents) / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 4 });

function sugestaoEncomenda(a: Artigo) {
  if (a.qtd_encomenda) return Number(a.qtd_encomenda);
  const alvo = Math.max(avisoDe(a) * 2, Number(a.stock_minimo) * 2);
  return Math.max(0, Math.ceil(alvo - Number(a.stock)));
}

export default function Inventario({ artigos, movimentos, onChange }: { artigos: Artigo[]; movimentos: Movimento[]; onChange: () => void }) {
  const [cat, setCat] = useState('todas');
  const [texto, setTexto] = useState('');
  const [soAlertas, setSoAlertas] = useState(false);
  const [verInativos, setVerInativos] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const [listaCompras, setListaCompras] = useState(false);

  const vis = artigos.filter(a => {
    if (!verInativos && !a.ativo) return false;
    if (cat !== 'todas' && a.categoria !== cat) return false;
    if (soAlertas && nivelStock(a) === 'ok') return false;
    if (texto) {
      const t = texto.toLowerCase();
      if (![a.nome, a.marca, a.tipo_material, a.cor, a.fornecedor].some(v => v?.toLowerCase().includes(t))) return false;
    }
    return true;
  }).sort((x, y) => {
    const ordem = { repor: 0, aviso: 1, ok: 2 } as const;
    return ordem[nivelStock(x)] - ordem[nivelStock(y)] || x.nome.localeCompare(y.nome);
  });

  const alertas = artigos.filter(a => nivelStock(a) !== 'ok');
  const valorStock = vis.reduce((acc, a) => acc + Math.max(0, Number(a.stock)) * Number(a.custo_unit_cents ?? 0), 0);

  const textoLista = alertas.map(a =>
    `• ${a.nome}${a.cor ? ` ${a.cor}` : ''}${a.marca ? ` (${a.marca})` : ''}: pedir ${fmtQtd(sugestaoEncomenda(a))} ${a.unidade} — tenho ${fmtQtd(a.stock)}${a.fornecedor ? ` · ${a.fornecedor}` : ''}${a.link_compra ? ` · ${a.link_compra}` : ''}`
  ).join('\n');

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <input placeholder="Procurar artigo, marca, cor, fornecedor…" value={texto} onChange={e => setTexto(e.target.value)} style={{ ...s.input, width: 260, padding: '8px 12px' }} />
        <select value={cat} onChange={e => setCat(e.target.value)} style={{ ...s.input, width: 'auto', padding: '8px 12px' }}>
          <option value="todas">Todas as categorias</option>
          {CATEGORIAS_ARTIGO.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <label style={{ fontSize: 13, color: '#cbd5e1', display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={soAlertas} onChange={e => setSoAlertas(e.target.checked)} /> Só alertas ({alertas.length})
        </label>
        <label style={{ fontSize: 13, color: '#64748b', display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={verInativos} onChange={e => setVerInativos(e.target.checked)} /> Inativos
        </label>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {alertas.length > 0 && <button style={s.btnGhost} onClick={() => setListaCompras(v => !v)}>🛒 Lista de compras</button>}
          <button style={s.btn} onClick={() => setNovo(v => !v)}>{novo ? 'Fechar' : '+ Novo artigo'}</button>
        </div>
      </div>

      {listaCompras && (
        <div style={{ ...s.card, marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <b>🛒 O que encomendar</b>
            <button style={s.btnGhost} onClick={() => navigator.clipboard?.writeText(textoLista)}>Copiar</button>
          </div>
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 13, color: '#cbd5e1', fontFamily: 'inherit', lineHeight: 1.7 }}>{textoLista}</pre>
          <p style={{ fontSize: 11, color: '#64748b', margin: '8px 0 0' }}>Quantidade = “quantidade a encomendar” do artigo; se não estiver definida, o suficiente para ficar no dobro do nível de aviso.</p>
        </div>
      )}

      {novo && <FormArtigo onDone={() => { setNovo(false); onChange(); }} />}

      <div style={{ fontSize: 13, color: '#94a3b8', marginBottom: 10 }}>
        {vis.length} artigos · valor em stock (a preço de custo): <b style={{ color: '#f1f5f9' }}>{eur(Math.round(valorStock))}</b>
      </div>

      {vis.length === 0 ? (
        <div style={{ ...s.card, textAlign: 'center', color: '#8a96aa' }}>
          {artigos.length === 0 ? 'Ainda não há artigos. Cria o primeiro (ex.: “PLA Basic Preto”, unidade g, mínimo 500) e regista a compra.' : 'Nada com estes filtros.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {vis.map(a => {
            const nivel = nivelStock(a);
            const [nlbl, ncor] = NIVEL[nivel];
            const custo = a.custo_unit_cents != null ? Number(a.custo_unit_cents) : null;
            const margem = custo != null && Number(a.vendido_qtd) > 0 ? Number(a.vendido_cents) - Number(a.vendido_qtd) * custo : null;
            const aviso = avisoDe(a);
            const pct = aviso > 0 ? Math.min(100, Math.max(0, (Number(a.stock) / (aviso * 2)) * 100)) : 100;
            const isOpen = aberto === a.id;
            return (
              <div key={a.id} style={{ ...s.card, padding: 16, opacity: a.ativo ? 1 : 0.55, borderColor: nivel === 'repor' ? 'rgba(248,113,113,0.45)' : nivel === 'aviso' ? 'rgba(251,191,36,0.35)' : '#1e293b' }}>
                <div onClick={() => setAberto(isOpen ? null : a.id)} style={{ display: 'grid', gridTemplateColumns: 'minmax(180px,2fr) minmax(150px,1.3fr) 1fr 1fr 1fr 20px', gap: 14, alignItems: 'center', cursor: 'pointer' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: '#f1f5f9' }}>{a.nome}
                      {a.produto_id && (a.venda_direta || a.venda_indireta) ? <>
                        {a.venda_direta && <span style={{ ...s.badge('rgba(52,211,153,0.15)', '#34d399'), marginLeft: 8 }}>loja</span>}
                        {a.venda_indireta && <span style={{ ...s.badge('rgba(96,165,250,0.15)', '#60a5fa'), marginLeft: 6 }}>parceiros</span>}
                      </> : a.revenda && <span style={{ ...s.badge('rgba(96,165,250,0.15)', '#60a5fa'), marginLeft: 8 }}>revenda</span>}
                    </div>
                    <div style={{ fontSize: 11, color: '#8a96aa' }}>{[a.categoria, a.marca, a.tipo_material, a.cor].filter(Boolean).join(' · ')}</div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <b style={{ color: ncor }}>{fmtQtd(a.stock)} {a.unidade}</b>
                      <span style={{ fontSize: 11, color: ncor }}>{nlbl}</span>
                    </div>
                    <div style={{ height: 5, background: '#1e293b', borderRadius: 4, marginTop: 5, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: ncor }} />
                    </div>
                    <div style={{ fontSize: 10, color: '#64748b', marginTop: 3 }}>mín. {fmtQtd(a.stock_minimo)} · aviso {fmtQtd(aviso)}</div>
                  </div>
                  <div style={{ fontSize: 12 }}>
                    <div style={{ color: '#8a96aa' }}>{a.custo_manual_cents != null ? 'Custo (indicado)' : 'Custo médio'}</div>
                    <div style={{ color: '#cbd5e1' }}>{eurUnit(custo)}/{a.unidade}</div>
                  </div>
                  <div style={{ fontSize: 12 }}>
                    <div style={{ color: '#8a96aa' }}>Vendido</div>
                    <div style={{ color: '#cbd5e1' }}>{fmtQtd(a.vendido_qtd)} {a.unidade} · {eur(Number(a.vendido_cents))}</div>
                    {margem != null && <div style={{ color: margem >= 0 ? '#34d399' : '#f87171' }}>margem {eur(Math.round(margem))}</div>}
                  </div>
                  <div style={{ fontSize: 12 }}>
                    <div style={{ color: '#8a96aa' }}>Uso próprio / produção</div>
                    <div style={{ color: '#cbd5e1' }}>{fmtQtd(a.uso_proprio_qtd)} / {fmtQtd(a.producao_qtd)} {a.unidade}</div>
                    {custo != null && Number(a.uso_proprio_qtd) + Number(a.producao_qtd) > 0 && (
                      <div style={{ color: '#64748b' }}>custo {eur(Math.round((Number(a.uso_proprio_qtd) + Number(a.producao_qtd)) * custo))}</div>
                    )}
                  </div>
                  <span style={{ color: '#8a96aa' }}>{isOpen ? '▴' : '▾'}</span>
                </div>

                {isOpen && (
                  <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid #1e293b' }}>
                    <FormMovimento artigo={a} onDone={onChange} />
                    <ListaMovimentos artigo={a} movimentos={movimentos.filter(m => m.artigo_id === a.id)} onChange={onChange} />
                    <LigacoesLoja artigo={a} />
                    <details style={{ marginTop: 14 }}>
                      <summary style={{ cursor: 'pointer', fontSize: 13, color: '#94a3b8' }}>✏️ Editar artigo (mínimo, aviso, fornecedor…)</summary>
                      <div style={{ marginTop: 12 }}><FormArtigo artigo={a} onDone={onChange} /></div>
                    </details>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

// ─── Criar / editar artigo ──────────────────────────────────────────────────

function FormArtigo({ artigo, onDone }: { artigo?: Artigo; onDone: () => void }) {
  const [f, setF] = useState({
    nome: artigo?.nome ?? '', categoria: artigo?.categoria ?? 'filamento', marca: artigo?.marca ?? '',
    tipo_material: artigo?.tipo_material ?? '', cor: artigo?.cor ?? '', unidade: artigo?.unidade ?? 'g',
    stock_minimo: artigo ? String(artigo.stock_minimo ?? '') : '', stock_aviso: artigo?.stock_aviso != null ? String(artigo.stock_aviso) : '',
    qtd_encomenda: artigo?.qtd_encomenda != null ? String(artigo.qtd_encomenda) : '',
    fornecedor: artigo?.fornecedor ?? '', link_compra: artigo?.link_compra ?? '',
    preco_venda: artigo?.preco_venda_cents != null ? String(artigo.preco_venda_cents / 100) : '',
    revenda: artigo?.revenda ?? false, ativo: artigo?.ativo ?? true, notas: artigo?.notas ?? '',
    stock_inicial: '', custo_inicial: '',
    custo_manual: artigo?.custo_manual_cents != null ? String(Number(artigo.custo_manual_cents) / 100) : '',
    na_loja: !!(artigo?.produto_id && (artigo.venda_direta || artigo.venda_indireta)),
    venda_direta: artigo?.venda_direta ?? true, venda_indireta: artigo?.venda_indireta ?? false,
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [fornecedores, setFornecedores] = useState<string[]>([]);
  useEffect(() => {
    supabase.from('prod_fornecedores').select('nome').eq('ativo', true).order('nome')
      .then(({ data }) => setFornecedores((data ?? []).map((x: { nome: string }) => x.nome)));
  }, []);
  const set = (k: keyof typeof f, v: any) => setF(x => ({ ...x, [k]: v }));

  async function guardar() {
    if (!f.nome.trim()) { setMsg('Indica o nome.'); return; }
    setMsg('');
    const dados = {
      nome: f.nome.trim(), categoria: f.categoria, marca: f.marca || null, tipo_material: f.tipo_material || null, cor: f.cor || null,
      unidade: f.unidade, stock_minimo: paraNum(f.stock_minimo) ?? 0, stock_aviso: paraNum(f.stock_aviso),
      qtd_encomenda: paraNum(f.qtd_encomenda), fornecedor: f.fornecedor || null, link_compra: f.link_compra || null,
      preco_venda_cents: paraCents(f.preco_venda), revenda: f.revenda || f.na_loja, ativo: f.ativo, notas: f.notas || null,
      custo_manual_cents: f.custo_manual.trim() === '' ? null : (() => { const v = Number(f.custo_manual.replace(',', '.')); return Number.isFinite(v) ? Math.round(v * 10000) / 100 : null; })(),
      venda_direta: f.na_loja && f.venda_direta, venda_indireta: f.na_loja && f.venda_indireta,
    };
    if (f.na_loja && !f.venda_direta && !f.venda_indireta) { setMsg('Escolhe venda direta, indireta ou as duas.'); return; }
    if (f.na_loja && !paraCents(f.preco_venda)) { setMsg('Para pôr à venda indica o preço de venda (PVP).'); return; }
    setBusy(true);
    if (artigo) {
      const { error } = await supabase.from('prod_inv_artigos').update(dados).eq('id', artigo.id);
      const errSync = error ? null : await sincronizarProduto(artigo.id, artigo.produto_id, Number(artigo.stock));
      setBusy(false);
      if (error || errSync) setMsg('Erro: ' + (error?.message ?? errSync)); else { setMsg('✓ Guardado'); onDone(); }
      return;
    }
    const { data, error } = await supabase.from('prod_inv_artigos').insert(dados).select('id').single();
    if (!error && data && paraNum(f.stock_inicial)) {
      // Stock que já tens em casa: entra como ajuste (não conta como despesa) ou como compra se indicares o custo
      const custo = paraCents(f.custo_inicial);
      await supabase.from('prod_inv_movimentos').insert({
        artigo_id: data.id, tipo: custo ? 'compra' : 'ajuste', quantidade: paraNum(f.stock_inicial), valor_cents: custo,
        notas: 'Stock inicial', fatura_estado: custo ? 'emitida' : 'sem_fatura',
      });
    }
    const errSync = !error && data ? await sincronizarProduto(data.id, null, paraNum(f.stock_inicial) ?? 0) : null;
    setBusy(false);
    if (error || errSync) setMsg('Erro: ' + (error?.message ?? errSync)); else onDone();
  }

  // "Adicionar à loja": cria (ou atualiza) o produto ligado. Venda direta = loja pública (ativo);
  // só indireta = só parceiros. Sem o visto, o produto ligado fica inativo (não é apagado).
  async function sincronizarProduto(artigoId: string, produtoId: string | null, stockAtual: number): Promise<string | null> {
    const pvp = paraCents(f.preco_venda);
    if (f.na_loja) {
      const estado = f.venda_direta ? 'ativo' : 'parceiro';
      if (produtoId) {
        const { error } = await supabase.from('prod_loja_produtos')
          .update({ estado, parceiros: f.venda_indireta, preco_cents: pvp ?? undefined, updated_at: new Date().toISOString() }).eq('id', produtoId);
        return error?.message ?? null;
      }
      const nome = [f.nome.trim(), f.cor.trim()].filter(Boolean).join(' ');
      const { data: prod, error } = await supabase.from('prod_loja_produtos').insert({
        nome, slug: `${slugify(nome)}-${Math.random().toString(36).slice(2, 6)}`,
        preco_cents: pvp ?? 0, estado, parceiros: f.venda_indireta, stock: Math.max(0, Math.floor(stockAtual)),
        tipo: f.categoria === 'filamento' ? 'filamento' : 'peca', descricao: f.notas || null,
      }).select('id').single();
      if (error || !prod) return 'produto da loja: ' + (error?.message ?? '');
      await supabase.from('prod_inv_ligacoes').insert({ produto_id: prod.id, artigo_id: artigoId, quantidade: 1, modo: 'venda' });
      const { error: e2 } = await supabase.from('prod_inv_artigos').update({ produto_id: prod.id }).eq('id', artigoId);
      return e2?.message ?? null;
    }
    if (produtoId) {
      const { error } = await supabase.from('prod_loja_produtos').update({ estado: 'inativo', parceiros: false, updated_at: new Date().toISOString() }).eq('id', produtoId);
      return error?.message ?? null;
    }
    return null;
  }

  const c = (label: string, el: React.ReactNode, w = 150) => <div style={{ width: w }}><label style={s.label}>{label}</label>{el}</div>;
  const inp = (k: keyof typeof f, ph = '', mode?: 'decimal') => <input value={f[k] as string} onChange={e => set(k, e.target.value)} placeholder={ph} inputMode={mode} style={s.input} />;

  return (
    <div style={{ ...s.card, padding: 18, marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
      {c('Nome', inp('nome', 'ex.: PLA Basic Preto'), 220)}
      {c('Categoria', <select value={f.categoria} onChange={e => set('categoria', e.target.value)} style={s.input}>{CATEGORIAS_ARTIGO.map(x => <option key={x}>{x}</option>)}</select>, 140)}
      {c('Marca', inp('marca', 'Bambu, Sunlu…'), 130)}
      {c('Material / tipo', inp('tipo_material', 'PLA, PETG, acrílica…'), 140)}
      {c('Cor', inp('cor'), 110)}
      {c('Unidade', <select value={f.unidade} onChange={e => set('unidade', e.target.value)} style={s.input}>{UNIDADES.map(x => <option key={x}>{x}</option>)}</select>, 90)}
      {c(`Mínimo (${f.unidade})`, inp('stock_minimo', 'ex.: 500', 'decimal'), 120)}
      {c(`Avisar a partir de`, inp('stock_aviso', 'vazio = 1,5 × mín.', 'decimal'), 150)}
      {c(`Encomendar de cada vez`, inp('qtd_encomenda', 'ex.: 3000', 'decimal'), 160)}
      {c('Fornecedor', <>
        <input list="fornecedores-artigo" value={f.fornecedor} onChange={e => set('fornecedor', e.target.value)} style={s.input} />
        <datalist id="fornecedores-artigo">{fornecedores.map(x => <option key={x} value={x} />)}</datalist>
      </>, 150)}
      {c('Link de compra', inp('link_compra', 'https://…'), 220)}
      {c((f.na_loja ? 'PVP' : 'Preço de venda') + ' (€/' + f.unidade + ')', inp('preco_venda', '', 'decimal'), 150)}
      {!artigo && c(`Stock que já tens (${f.unidade})`, inp('stock_inicial', '', 'decimal'), 170)}
      {!artigo && c('Custo desse stock (€)', inp('custo_inicial', 'opcional', 'decimal'), 160)}
      {c('Notas', inp('notas'), 220)}
      {c(`Custo por ${f.unidade} (€)`, inp('custo_manual', artigo?.custo_compras_cents != null ? `média compras: ${(Number(artigo.custo_compras_cents) / 100).toFixed(3)}` : 'vazio = média das compras', 'decimal'), 190)}
      <div style={{ width: '100%', display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', padding: '10px 12px', background: '#0a1120', borderRadius: 10 }}>
        <label style={{ fontSize: 13, color: '#f1f5f9', display: 'flex', gap: 6, alignItems: 'center', fontWeight: 700 }}>
          <input type="checkbox" checked={f.na_loja} onChange={e => set('na_loja', e.target.checked)} /> 🛒 Adicionar à loja (pôr à venda)
        </label>
        {f.na_loja ? <>
          <label style={{ fontSize: 13, color: '#cbd5e1', display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={f.venda_direta} onChange={e => set('venda_direta', e.target.checked)} /> Venda direta (loja pública)
          </label>
          <label style={{ fontSize: 13, color: '#cbd5e1', display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={f.venda_indireta} onChange={e => set('venda_indireta', e.target.checked)} /> Venda indireta (parceiros)
          </label>
          <span style={{ fontSize: 12, color: '#8a96aa' }}>
            {artigo?.produto_id ? <>Ligado a um <a href={`/admin/loja/${artigo.produto_id}`} style={{ color: '#60a5fa' }}>produto da loja</a> (fotos, descrição e preço de parceiro editam-se lá).</>
              : 'Ao guardar, cria um produto da loja com o PVP e o stock deste artigo; as vendas descontam o stock.'}
          </span>
        </> : (
          <span style={{ fontSize: 12, color: '#8a96aa' }}>Sem o visto fica só para uso próprio (ex.: filamentos).{artigo?.produto_id ? ' O produto ligado fica inativo.' : ''}</span>
        )}
      </div>
      {artigo && (
        <label style={{ fontSize: 13, color: '#cbd5e1', display: 'flex', gap: 6, alignItems: 'center', paddingBottom: 10 }}>
          <input type="checkbox" checked={f.ativo} onChange={e => set('ativo', e.target.checked)} /> Ativo
        </label>
      )}
      <button style={s.btn} onClick={guardar} disabled={busy}>{busy ? '…' : artigo ? 'Guardar alterações' : 'Criar artigo'}</button>
      {msg && <p style={{ width: '100%', margin: 0, fontSize: 12, color: msg.startsWith('✓') ? '#34d399' : '#f87171' }}>{msg}</p>}
    </div>
  );
}

// ─── Registar movimento ─────────────────────────────────────────────────────

function FormMovimento({ artigo, onDone }: { artigo: Artigo; onDone: () => void }) {
  const [tipo, setTipo] = useState('compra');
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [qtd, setQtd] = useState('');
  const [valor, setValor] = useState('');
  const [entidade, setEntidade] = useState(artigo.fornecedor ?? '');
  const [pago, setPago] = useState(true);
  const [fatura, setFatura] = useState<FaturaEstado>('emitida');
  const [faturaNumero, setFaturaNumero] = useState('');
  const [notas, setNotas] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const temValor = tipo === 'compra' || tipo === 'venda';
  const sugestaoVenda = tipo === 'venda' && artigo.preco_venda_cents && paraNum(qtd)
    ? Math.round(artigo.preco_venda_cents * (paraNum(qtd) ?? 0)) : null;

  function mudarTipo(t: string) {
    setTipo(t);
    setEntidade(t === 'compra' ? (artigo.fornecedor ?? '') : '');
    setFatura(t === 'compra' ? 'emitida' : t === 'venda' ? 'por_faturar' : 'sem_fatura');
  }

  async function guardar() {
    const q = paraNum(qtd);
    if (!q) { setMsg('Indica a quantidade.'); return; }
    let cents = temValor ? paraCents(valor) : null;
    if (tipo === 'venda' && cents == null) cents = sugestaoVenda;
    if (tipo === 'compra' && cents == null) { setMsg('Indica quanto pagaste.'); return; }
    setBusy(true); setMsg('');
    const { error } = await supabase.from('prod_inv_movimentos').insert({
      artigo_id: artigo.id, data, tipo, quantidade: q, valor_cents: cents, entidade: entidade || null,
      pago: temValor ? pago : true, pago_em: temValor && pago ? data : null,
      fatura_estado: temValor ? fatura : 'sem_fatura', fatura_numero: faturaNumero || null, notas: notas || null,
    });
    setBusy(false);
    if (error) setMsg('Erro: ' + error.message); else { setQtd(''); setValor(''); setNotas(''); setFaturaNumero(''); setMsg('✓ Registado'); onDone(); }
  }

  const c = (label: string, el: React.ReactNode, w = 140) => <div style={{ width: w }}><label style={s.label}>{label}</label>{el}</div>;

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', marginBottom: 14 }}>
      {c('Movimento', (
        <select value={tipo} onChange={e => mudarTipo(e.target.value)} style={s.input}>
          {Object.entries(TIPO_MOV_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      ), 160)}
      {c('Data', <input type="date" value={data} onChange={e => setData(e.target.value)} style={s.input} />, 145)}
      {c(`Quantidade (${artigo.unidade})${tipo === 'ajuste' ? ' ±' : ''}`, <input value={qtd} onChange={e => setQtd(e.target.value)} inputMode="decimal" style={s.input} placeholder={tipo === 'ajuste' ? 'ex.: -120' : ''} />, 150)}
      {temValor && c(tipo === 'compra' ? 'Paguei (€ total)' : 'Vendi por (€ total)', (
        <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" style={s.input}
          placeholder={sugestaoVenda ? (sugestaoVenda / 100).toFixed(2).replace('.', ',') : '0,00'} />
      ), 140)}
      {temValor && c(tipo === 'compra' ? 'Fornecedor' : 'Cliente', <input value={entidade} onChange={e => setEntidade(e.target.value)} style={s.input} />, 160)}
      {temValor && c('Fatura', (
        <select value={fatura} onChange={e => setFatura(e.target.value as FaturaEstado)} style={s.input}>
          <option value="por_faturar">{tipo === 'compra' ? 'Falta pedir' : 'Por faturar'}</option>
          <option value="emitida">{tipo === 'compra' ? 'Tenho fatura' : 'Emitida'}</option>
          <option value="sem_fatura">Sem fatura</option>
        </select>
      ), 140)}
      {temValor && fatura === 'emitida' && c('Nº fatura', <input value={faturaNumero} onChange={e => setFaturaNumero(e.target.value)} style={s.input} />, 110)}
      {c('Notas', <input value={notas} onChange={e => setNotas(e.target.value)} style={s.input} placeholder={tipo === 'uso_proprio' ? 'para quê?' : ''} />, 180)}
      {temValor && (
        <label style={{ fontSize: 13, color: '#cbd5e1', display: 'flex', gap: 6, alignItems: 'center', paddingBottom: 10 }}>
          <input type="checkbox" checked={pago} onChange={e => setPago(e.target.checked)} /> {tipo === 'compra' ? 'Pago' : 'Recebido'}
        </label>
      )}
      <button style={s.btn} onClick={guardar} disabled={busy}>{busy ? '…' : 'Registar'}</button>
      {msg && <span style={{ fontSize: 12, color: msg.startsWith('✓') ? '#34d399' : '#f87171' }}>{msg}</span>}
    </div>
  );
}

function ListaMovimentos({ artigo, movimentos, onChange }: { artigo: Artigo; movimentos: Movimento[]; onChange: () => void }) {
  if (movimentos.length === 0) return <p style={{ fontSize: 12, color: '#64748b' }}>Sem movimentos ainda.</p>;
  async function apagar(m: Movimento) {
    if (!await confirmar('Apagar este movimento? O stock é recalculado e não dá para desfazer.')) return;
    const { error } = await supabase.from('prod_inv_movimentos').delete().eq('id', m.id);
    if (error) void avisar('Erro: ' + error.message); else onChange();
  }
  return (
    <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid #1e293b', borderRadius: 10 }}>
      <table style={s.table}>
        <tbody>
          {movimentos.map(m => {
            const entra = m.tipo === 'compra' || (m.tipo === 'ajuste' && Number(m.quantidade) >= 0);
            return (
              <tr key={m.id}>
                <td style={{ ...s.td, padding: '8px 12px', fontSize: 12, color: '#8a96aa' }}>{new Date(m.data).toLocaleDateString('pt-PT')}</td>
                <td style={{ ...s.td, padding: '8px 12px', fontSize: 12 }}>{TIPO_MOV_LABEL[m.tipo] ?? m.tipo}</td>
                <td style={{ ...s.td, padding: '8px 12px', fontSize: 12, color: entra ? '#34d399' : '#fca5a5', fontWeight: 700 }}>
                  {entra ? '+' : '−'}{fmtQtd(Math.abs(Number(m.quantidade)))} {artigo.unidade}
                </td>
                <td style={{ ...s.td, padding: '8px 12px', fontSize: 12 }}>{m.valor_cents != null ? eur(m.valor_cents) : ''}</td>
                <td style={{ ...s.td, padding: '8px 12px', fontSize: 12, color: '#8a96aa' }}>{m.encomenda_id && <span title="Descontado automaticamente pela loja">🛒 </span>}{[m.entidade, m.notas].filter(Boolean).join(' · ')}</td>
                <td style={{ ...s.td, padding: '8px 12px' }}>
                  <button onClick={() => apagar(m)} title="Apagar" style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}>✕</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Ligações à loja: o que cada produto gasta/vende deste artigo ───────────

interface ProdutoLoja { id: string; nome: string; estado: string; variantes: { id: string; cor: string | null; tamanho: string | null }[] }
interface Ligacao { id: string; produto_id: string; variante_id: string | null; quantidade: number; modo: 'producao' | 'venda' }

let cacheProdutos: ProdutoLoja[] | null = null;
async function carregarProdutos(): Promise<ProdutoLoja[]> {
  if (cacheProdutos) return cacheProdutos;
  const { data } = await supabase.from('prod_loja_produtos')
    .select('id, nome, estado, prod_loja_variantes(id, cor, tamanho)').order('nome');
  cacheProdutos = (data ?? []).map((p: any) => ({ id: p.id, nome: p.nome, estado: p.estado, variantes: p.prod_loja_variantes ?? [] }));
  return cacheProdutos;
}

function LigacoesLoja({ artigo }: { artigo: Artigo }) {
  const [produtos, setProdutos] = useState<ProdutoLoja[]>([]);
  const [ligs, setLigs] = useState<Ligacao[]>([]);
  const [prodId, setProdId] = useState('');
  const [varId, setVarId] = useState('');
  const [qtd, setQtd] = useState('');
  const [modo, setModo] = useState<'producao' | 'venda'>(artigo.revenda ? 'venda' : 'producao');
  const [msg, setMsg] = useState('');

  const carregar = async () => {
    const [ps, { data }] = await Promise.all([
      carregarProdutos(),
      supabase.from('prod_inv_ligacoes').select('id, produto_id, variante_id, quantidade, modo').eq('artigo_id', artigo.id),
    ]);
    setProdutos(ps); setLigs((data ?? []) as Ligacao[]);
  };
  useEffect(() => { carregar(); }, [artigo.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const prod = produtos.find(p => p.id === prodId);
  const nomeVar = (v: { cor: string | null; tamanho: string | null }) => [v.cor, v.tamanho].filter(Boolean).join(' / ') || '(sem nome)';

  async function adicionar() {
    const q = paraNum(qtd);
    if (!prodId || !q || q <= 0) { setMsg('Escolhe o produto e a quantidade por unidade.'); return; }
    const { error } = await supabase.from('prod_inv_ligacoes').insert({ produto_id: prodId, variante_id: varId || null, artigo_id: artigo.id, quantidade: q, modo });
    if (error) { setMsg('Erro: ' + error.message); return; }
    setMsg(''); setQtd(''); setVarId(''); carregar();
  }
  async function remover(id: string) {
    await supabase.from('prod_inv_ligacoes').delete().eq('id', id);
    carregar();
  }

  return (
    <div style={{ marginTop: 16 }}>
      <p style={{ ...s.label, marginBottom: 8 }}>🛒 Ligação à loja — desconta automaticamente quando a encomenda fica paga</p>
      {ligs.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}>
          {ligs.map(l => {
            const p = produtos.find(x => x.id === l.produto_id);
            const v = p?.variantes.find(x => x.id === l.variante_id);
            return (
              <div key={l.id} style={{ fontSize: 13, color: '#cbd5e1', display: 'flex', gap: 8, alignItems: 'center' }}>
                <span>{l.modo === 'venda' ? '💶 vende' : '🖨️ gasta'} <b>{fmtQtd(l.quantidade)} {artigo.unidade}</b> por cada</span>
                <span style={{ color: '#f1f5f9' }}>{p?.nome ?? 'produto apagado'}</span>
                <span style={{ color: '#8a96aa' }}>{v ? `· ${nomeVar(v)}` : '· todas as variantes'}</span>
                <button onClick={() => remover(l.id)} title="Remover" style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}>✕</button>
              </div>
            );
          })}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={prodId} onChange={e => { setProdId(e.target.value); setVarId(''); }} style={{ ...s.input, width: 280, padding: '7px 10px', fontSize: 13 }}>
          <option value="">— produto da loja —</option>
          {produtos.map(p => <option key={p.id} value={p.id}>{p.nome}{p.estado !== 'ativo' ? ` (${p.estado})` : ''}</option>)}
        </select>
        {prod && prod.variantes.length > 0 && (
          <select value={varId} onChange={e => setVarId(e.target.value)} style={{ ...s.input, width: 180, padding: '7px 10px', fontSize: 13 }}>
            <option value="">Todas as variantes</option>
            {prod.variantes.map(v => <option key={v.id} value={v.id}>{nomeVar(v)}</option>)}
          </select>
        )}
        <select value={modo} onChange={e => setModo(e.target.value as any)} style={{ ...s.input, width: 150, padding: '7px 10px', fontSize: 13 }}>
          <option value="producao">🖨️ Gasta (produção)</option>
          <option value="venda">💶 Vende o material</option>
        </select>
        <input value={qtd} onChange={e => setQtd(e.target.value)} inputMode="decimal" placeholder={`${artigo.unidade} por unidade`} style={{ ...s.input, width: 130, padding: '7px 10px', fontSize: 13 }} />
        <button style={{ ...s.btnGhost, padding: '7px 14px' }} onClick={adicionar}>+ Ligar</button>
        {msg && <span style={{ fontSize: 12, color: '#f87171' }}>{msg}</span>}
      </div>
      <p style={{ fontSize: 11, color: '#64748b', margin: '6px 0 0' }}>
        Ex.: “Brincos estrela · Dourado” gasta 4 g deste PLA. Uma ligação a “todas as variantes” soma-se às de cada cor (útil para embalagens ou argolas).
      </p>
    </div>
  );
}
