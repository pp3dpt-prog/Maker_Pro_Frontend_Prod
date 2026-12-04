'use client';
// Painel do Parceiro/Revendedor: catálogo, pedido por código ou a partir do catálogo,
// notas de personalização por peça, custo/PVP/lucro em tempo real, portes, código de campanha
// e prazo de pagamento. Pronto pagamento → segue para o Stripe no fim.
// Separadores: Nova encomenda · Rascunhos (guardar e continuar depois) · As minhas encomendas · Ficheiros.
// No fim pode encomendar ou pedir proposta (mensagem para a pp3d: revisão de preço, dúvidas…).
import { useEffect, useMemo, useState } from 'react';
import ParceiroFicheiros from '@/components/ParceiroFicheiros';
import MinhasEncomendas from '@/components/parceiro/MinhasEncomendas';
import PagarEncomenda from '@/components/parceiro/PagarEncomenda';
import { eur } from '@/lib/loja';
import { calcularPedido, precoBaseParceiro, prazoLabel, type CodigoParceiro, type PortesParceiro, type Prazo } from '@/lib/revendedores';

type Variante = { id: string; label: string; pvp_cents: number; cor_hex: string | null };
type Produto = {
  id: string; codigo: string; nome: string; slug: string; descricao: string | null; pvp_cents: number; preco_parceiro_cents: number | null;
  imagem: string | null; exclusivo: boolean; permite_personalizar: boolean; stock: number | null;
  sob_encomenda: boolean; variantes: Variante[];
  textos_por_unidade: boolean; texto_label: string; texto_max: number | null;
};
type Revendedor = {
  nome_loja: string | null; desconto_percent: number; pagamentos: Prazo[];
  morada: { nome?: string; morada?: string; codigo_postal?: string; cidade?: string; telefone?: string } | null;
  nif: string | null;
};
type Linha = { key: string; produto_id: string; variante_id: string | null; quantidade: number; notas: string; textos?: string };

// Lista "um por linha" → textos (ignora linhas vazias)
const listaTextos = (raw?: string) => (raw ?? '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
type Rascunho = { id: string; nome: string; updated_at: string; dados: { linhas?: Omit<Linha, 'key'>[]; codigo?: string; prazo?: Prazo; morada?: Record<string, string>; nif?: string; notas?: string } };
type Aba = 'nova' | 'rascunhos' | 'encomendas' | 'ficheiros';

const c = {
  card: { padding: 22, background: '#1e293b', borderRadius: 16, border: '1px solid #334155', marginBottom: 20 } as const,
  input: { width: '100%', background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: '9px 11px', color: '#f1f5f9', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' } as const,
  btn: { padding: '10px 18px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' } as const,
  ghost: { padding: '7px 12px', background: 'transparent', color: '#94a3b8', border: '1px solid #334155', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' } as const,
  h3: { margin: '0 0 14px', fontSize: 16 } as const,
  muted: { color: '#8a96aa', fontSize: 13 } as const,
};

let seq = 0;
const novaKey = () => `l${Date.now()}_${seq++}`;

export default function PainelParceiro() {
  const [rev, setRev] = useState<Revendedor | null>(null);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [portes, setPortes] = useState<PortesParceiro>({ portes_cents: 0, gratis_acima_cents: 5000 });
  const [erroCarregar, setErroCarregar] = useState('');
  const [aCarregar, setACarregar] = useState(true);

  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [pesquisa, setPesquisa] = useState('');
  const [codigoPeca, setCodigoPeca] = useState('');
  const [msgCodigoPeca, setMsgCodigoPeca] = useState('');

  const [codigoTxt, setCodigoTxt] = useState('');
  const [codigo, setCodigo] = useState<CodigoParceiro | null>(null);
  const [msgCodigo, setMsgCodigo] = useState('');

  const [prazo, setPrazo] = useState<Prazo | null>(null);
  const [morada, setMorada] = useState({ nome: '', morada: '', codigo_postal: '', cidade: '', telefone: '' });
  const [nif, setNif] = useState('');
  const [notas, setNotas] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  const [aba, setAba] = useState<Aba>('nova');
  const [rascunhos, setRascunhos] = useState<Rascunho[]>([]);
  const [rascunhoId, setRascunhoId] = useState<string | null>(null);
  const [rascunhoNome, setRascunhoNome] = useState('');
  const [msgRascunho, setMsgRascunho] = useState('');
  const [modoProposta, setModoProposta] = useState(false);
  const [mensagemProposta, setMensagemProposta] = useState('');
  const [versaoEncomendas, setVersaoEncomendas] = useState(0);
  const [aPagar, setAPagar] = useState<{ id: string; numero: number; total: number; telefone: string } | null>(null);

  useEffect(() => {
    (async () => {
      const res = await fetch('/api/parceiros/catalogo');
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setErroCarregar(json.error || 'Não foi possível carregar o catálogo.'); setACarregar(false); return; }
      setRev(json.revendedor); setProdutos(json.produtos); setPortes(json.portes);
      setPrazo(json.revendedor.pagamentos[0] ?? null);
      const m = json.revendedor.morada ?? {};
      setMorada({ nome: m.nome ?? json.revendedor.nome_loja ?? '', morada: m.morada ?? '', codigo_postal: m.codigo_postal ?? '', cidade: m.cidade ?? '', telefone: m.telefone ?? '' });
      setNif(json.revendedor.nif ?? '');
      setACarregar(false);
      carregarRascunhos();
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function carregarRascunhos() {
    const res = await fetch('/api/parceiros/rascunhos');
    if (res.ok) setRascunhos((await res.json()).rascunhos);
  }

  async function guardarRascunho() {
    setMsgRascunho('');
    if (!linhas.length) { setMsgRascunho('Adiciona pelo menos uma peça antes de guardar.'); return; }
    const res = await fetch('/api/parceiros/rascunhos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: rascunhoId ?? undefined,
        nome: rascunhoNome,
        dados: { linhas: linhas.map(({ key: _k, ...l }) => l), codigo: codigo?.codigo ?? codigoTxt, prazo, morada, nif, notas },
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setMsgRascunho(json.error || 'Não foi possível guardar.'); return; }
    setRascunhoId(json.id);
    setMsgRascunho('Rascunho guardado. Podes continuar mais tarde em "Rascunhos".');
    carregarRascunhos();
  }

  async function abrirRascunho(r: Rascunho) {
    const d = r.dados ?? {};
    const validas = (d.linhas ?? []).filter(l => porId[l.produto_id]);
    setLinhas(validas.map(l => ({ ...l, key: novaKey() })));
    setRascunhoId(r.id); setRascunhoNome(r.nome);
    if (d.prazo && rev?.pagamentos.includes(d.prazo)) setPrazo(d.prazo);
    if (d.morada) setMorada(m => ({ ...m, ...d.morada }));
    if (d.nif != null) setNif(d.nif);
    setNotas(d.notas ?? '');
    setCodigoTxt(d.codigo ?? ''); setCodigo(null); setMsgCodigo('');
    setSucesso(''); setErro(''); setModoProposta(false);
    setMsgRascunho(validas.length < (d.linhas ?? []).length ? 'Algumas peças deste rascunho já não estão no teu catálogo e foram retiradas.' : '');
    setAba('nova');
    if (d.codigo) await aplicarCodigo(d.codigo);
  }

  async function apagarRascunho(r: Rascunho) {
    if (!confirm(`Apagar o rascunho "${r.nome}"?`)) return;
    await fetch(`/api/parceiros/rascunhos?id=${r.id}`, { method: 'DELETE' });
    if (rascunhoId === r.id) { setRascunhoId(null); setRascunhoNome(''); }
    carregarRascunhos();
  }

  function novaEncomenda() {
    setLinhas([]); setRascunhoId(null); setRascunhoNome(''); setCodigo(null); setCodigoTxt(''); setMsgCodigo('');
    setNotas(''); setMsgRascunho(''); setModoProposta(false); setMensagemProposta(''); setErro(''); setSucesso('');
  }

  const porId = useMemo(() => Object.fromEntries(produtos.map(p => [p.id, p])), [produtos]);
  const pvpDe = (l: Linha) => {
    const p = porId[l.produto_id];
    return (l.variante_id && p?.variantes.find(v => v.id === l.variante_id)?.pvp_cents) || p?.pvp_cents || 0;
  };

  const resumo = useMemo(() => calcularPedido(
    linhas.map(l => ({ produto_id: l.produto_id, pvp_cents: pvpDe(l), quantidade: l.quantidade, parceiro_cents: porId[l.produto_id]?.preco_parceiro_cents })),
    rev?.desconto_percent ?? 0, codigo, prazo, portes,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [linhas, rev, codigo, prazo, portes, porId]);

  function adicionar(p: Produto) {
    setLinhas(prev => [...prev, { key: novaKey(), produto_id: p.id, variante_id: p.variantes[0]?.id ?? null, quantidade: 1, notas: '', ...(p.textos_por_unidade ? { textos: '' } : {}) }]);
    setSucesso('');
  }

  function adicionarPorCodigo() {
    const cod = codigoPeca.trim().toUpperCase();
    if (!cod) return;
    const p = produtos.find(x => x.codigo === cod);
    if (!p) { setMsgCodigoPeca(`Não há nenhuma peça com o código "${cod}" no teu catálogo.`); return; }
    adicionar(p); setCodigoPeca(''); setMsgCodigoPeca(`Adicionado: ${p.nome}`);
  }

  function alterar(key: string, patch: Partial<Linha>) {
    setLinhas(prev => prev.map(l => l.key === key ? { ...l, ...patch } : l));
  }

  async function aplicarCodigo(valor?: string) {
    setMsgCodigo('');
    const txt = (valor ?? codigoTxt).trim();
    if (!txt) { setCodigo(null); return; }
    const res = await fetch('/api/parceiros/codigo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: txt }) });
    const json = await res.json().catch(() => ({}));
    if (res.ok) { setCodigo(json.codigo); setMsgCodigo(json.codigo.descricao || 'Código aplicado.'); }
    else { setCodigo(null); setMsgCodigo(json.error || 'Código inválido.'); }
  }

  async function encomendar(acao: 'encomendar' | 'proposta') {
    setErro(''); setSucesso('');
    if (!linhas.length) { setErro('Adiciona pelo menos uma peça.'); return; }
    if (!prazo) { setErro('Escolhe a forma de pagamento.'); return; }
    if (!morada.nome || !morada.morada || !morada.codigo_postal || !morada.cidade) { setErro('Preenche a morada de envio.'); return; }
    for (const l of linhas) {
      const p = porId[l.produto_id];
      if (!p?.textos_por_unidade) continue;
      const lista = listaTextos(l.textos);
      if (!lista.length) { setErro(`Escreve os ${p.texto_label.toLowerCase()}s de "${p.nome}" (um por linha).`); return; }
      const longo = p.texto_max ? lista.find(x => x.length > p.texto_max!) : undefined;
      if (longo) { setErro(`"${longo}" tem mais de ${p.texto_max} caracteres (${p.nome}).`); return; }
    }
    if (acao === 'proposta' && !mensagemProposta.trim()) { setErro('Escreve o que pretendes: revisão de preço, esclarecimento…'); return; }
    setAEnviar(true);
    try {
      const res = await fetch('/api/parceiros/pedido', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao, mensagem: mensagemProposta, rascunho_id: rascunhoId,
          itens: linhas.map(l => ({ produto_id: l.produto_id, variante_id: l.variante_id, quantidade: l.quantidade, notas: l.notas, textos: porId[l.produto_id]?.textos_por_unidade ? listaTextos(l.textos) : undefined })),
          codigo: codigo?.codigo ?? '', prazo, morada, nif, notas,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Não foi possível enviar o pedido.');
      const tel = morada.telefone;
      novaEncomenda();
      if (json.tipo === 'pagar') {
        setAPagar({ id: json.encomenda_id, numero: json.numero, total: json.total_cents, telefone: tel });
        carregarRascunhos(); setVersaoEncomendas(v => v + 1);
        setAEnviar(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setSucesso(json.tipo === 'proposta'
        ? `Pedido de proposta nº ${json.numero} enviado. A resposta da pp3d aparece em "As minhas encomendas".`
        : `Encomenda nº ${json.numero} registada (${prazoLabel(prazo)}). Acompanha-a em "As minhas encomendas".`);
      carregarRascunhos();
      setVersaoEncomendas(v => v + 1);
    } catch (e: any) {
      setErro(e.message);
    }
    setAEnviar(false);
  }

  if (aCarregar) return <p style={c.muted}>A carregar o catálogo…</p>;
  if (erroCarregar) return (
    <div>
      <div style={{ ...c.card, borderColor: '#713f12' }}><p style={{ margin: 0, color: '#fde68a' }}>{erroCarregar}</p></div>
      <ParceiroFicheiros modo="parceiro" />
    </div>
  );

  const q = pesquisa.trim().toLowerCase();
  const visiveis = produtos.filter(p => !q || p.nome.toLowerCase().includes(q) || p.codigo.toLowerCase().includes(q));

  const abas: { id: Aba; label: string }[] = [
    { id: 'nova', label: rascunhoId ? `🧾 ${rascunhoNome || 'Rascunho'}` : '🧾 Nova encomenda' },
    { id: 'rascunhos', label: `💾 Rascunhos${rascunhos.length ? ` (${rascunhos.length})` : ''}` },
    { id: 'encomendas', label: '📦 As minhas encomendas' },
    { id: 'ficheiros', label: '📁 Ficheiros da pp3d' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, flexWrap: 'wrap' }}>
        {abas.map(a => (
          <button key={a.id} onClick={() => setAba(a.id)}
            style={{ ...c.ghost, padding: '9px 14px', fontSize: 13, background: aba === a.id ? '#1d4ed8' : 'transparent', color: aba === a.id ? '#fff' : '#94a3b8', borderColor: aba === a.id ? '#1d4ed8' : '#334155' }}>
            {a.label}
          </button>
        ))}
      </div>

      {aba === 'rascunhos' && (
        <div style={c.card}>
          <h3 style={c.h3}>💾 Rascunhos guardados</h3>
          {!rascunhos.length && <p style={{ ...c.muted, margin: 0 }}>Ainda não guardaste nenhum rascunho. Numa encomenda, usa &quot;Guardar rascunho&quot; para continuar mais tarde.</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rascunhos.map(r => {
              const n = (r.dados?.linhas ?? []).reduce((a, l) => a + (l.quantidade || 0), 0);
              return (
                <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: '#0f172a', borderRadius: 10, border: `1px solid ${rascunhoId === r.id ? '#1d4ed8' : '#1e293b'}` }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700 }}>{r.nome}</div>
                    <div style={c.muted}>{n} peça(s) · guardado a {new Date(r.updated_at).toLocaleString('pt-PT')}</div>
                  </div>
                  <button onClick={() => abrirRascunho(r)} style={c.btn}>Continuar</button>
                  <button onClick={() => apagarRascunho(r)} style={{ ...c.ghost, color: '#f87171', borderColor: '#451a1a' }}>Apagar</button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {aba === 'encomendas' && <MinhasEncomendas key={versaoEncomendas} />}
      {aba === 'ficheiros' && <ParceiroFicheiros modo="parceiro" />}

      {aba === 'nova' && aPagar && (
        <div style={{ marginBottom: 20 }}>
          <PagarEncomenda key={aPagar.id} encomendaId={aPagar.id} numero={aPagar.numero} totalCents={aPagar.total} telefone={aPagar.telefone}
            onPago={() => setVersaoEncomendas(v => v + 1)}
            onFechar={() => { setAPagar(null); setSucesso(`Encomenda nº ${aPagar.numero} registada. Podes pagá-la mais tarde em "As minhas encomendas".`); }} />
        </div>
      )}
      {aba === 'nova' && <>
      {sucesso && <div style={{ ...c.card, borderColor: '#166534' }}><p style={{ margin: 0, color: '#4ade80' }}>{sucesso}</p></div>}
      {/* Condições */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, marginBottom: 20 }}>
        <Info titulo="O TEU DESCONTO" valor={`${rev!.desconto_percent}% sobre o PVP`} cor="#4ade80" />
        <Info titulo="PAGAMENTO" valor={rev!.pagamentos.map(prazoLabel).join(' · ')} cor="#60a5fa" />
        <Info titulo="PORTES" valor={portes.gratis_acima_cents != null ? `Grátis a pronto ou acima de ${eur(portes.gratis_acima_cents)}` : 'Grátis a pronto pagamento'} cor="#a78bfa" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gap: 20, alignItems: 'start' }}>
        <div>
          {/* Adicionar por código */}
          <div style={c.card}>
            <h3 style={c.h3}>➕ Adicionar por código do catálogo</h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <input value={codigoPeca} onChange={e => setCodigoPeca(e.target.value)} onKeyDown={e => e.key === 'Enter' && adicionarPorCodigo()}
                placeholder="Ex.: PP-001" style={{ ...c.input, textTransform: 'uppercase' }} />
              <button onClick={adicionarPorCodigo} style={c.btn}>Adicionar</button>
            </div>
            {msgCodigoPeca && <p style={{ ...c.muted, margin: '8px 0 0' }}>{msgCodigoPeca}</p>}
          </div>

          {/* Pedido */}
          <div style={c.card}>
            <h3 style={c.h3}>🧾 O teu pedido</h3>
            {!linhas.length && <p style={{ ...c.muted, margin: 0 }}>Ainda sem peças. Adiciona pelo código ou escolhe no catálogo abaixo.</p>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {linhas.map((l, i) => {
                const p = porId[l.produto_id];
                const r = resumo.linhas[i];
                if (!p) return null;
                return (
                  <div key={l.key} style={{ padding: 14, background: '#0f172a', borderRadius: 12, border: '1px solid #1e293b' }}>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                      {p.imagem && <img src={p.imagem} alt="" style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8 }} />}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 11, color: '#60a5fa', fontWeight: 700 }}>{p.codigo}{p.exclusivo && ' · ⭐ Exclusivo'}</div>
                        <div style={{ fontWeight: 700 }}>{p.nome}</div>
                        <div style={{ ...c.muted, marginTop: 2 }}>
                          PVP {eur(pvpDe(l))} · tu pagas <strong style={{ color: '#f1f5f9' }}>{eur(r?.unit_cents)}</strong>/un.
                          {r?.codigo_aplicado && codigo?.ambito === 'produto' && <span style={{ color: '#fbbf24' }}> · código aplicado</span>}
                        </div>
                      </div>
                      <button onClick={() => setLinhas(prev => prev.filter(x => x.key !== l.key))} style={{ ...c.ghost, color: '#f87171', borderColor: '#451a1a' }}>✕</button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: p.variantes.length ? '90px 1fr' : '90px', gap: 8, marginTop: 10 }}>
                      <input type="number" min={1} max={1000} value={l.quantidade} disabled={p.textos_por_unidade}
                        onChange={e => alterar(l.key, { quantidade: Math.max(1, Math.min(1000, Number(e.target.value) || 1)) })}
                        style={{ ...c.input, opacity: p.textos_por_unidade ? 0.7 : 1 }}
                        title={p.textos_por_unidade ? `Quantidade = número de ${p.texto_label.toLowerCase()}s` : 'Quantidade'} />
                      {p.variantes.length > 0 && (
                        <select value={l.variante_id ?? ''} onChange={e => alterar(l.key, { variante_id: e.target.value || null })} style={c.input}>
                          {p.variantes.map(v => <option key={v.id} value={v.id}>{v.label}{v.pvp_cents !== p.pvp_cents ? ` — PVP ${eur(v.pvp_cents)}` : ''}</option>)}
                        </select>
                      )}
                    </div>
                    {p.textos_por_unidade && (() => {
                      const lista = listaTextos(l.textos);
                      const longos = p.texto_max ? lista.filter(x => x.length > p.texto_max!) : [];
                      return (
                        <div style={{ marginTop: 8 }}>
                          <label style={{ ...lbl, marginBottom: 4 }}>
                            {p.texto_label}s — um por linha ({lista.length} = {lista.length} unidade{lista.length === 1 ? '' : 's'})
                          </label>
                          <textarea value={l.textos ?? ''} rows={Math.min(10, Math.max(3, lista.length + 1))}
                            onChange={e => alterar(l.key, { textos: e.target.value, quantidade: Math.max(1, listaTextos(e.target.value).length) })}
                            placeholder={`${p.texto_label === 'Nome' ? 'Maria\nJoão\nInês' : `${p.texto_label} 1\n${p.texto_label} 2`}\n… (podes colar uma lista do Excel)`}
                            style={{ ...c.input, resize: 'vertical', fontFamily: 'inherit' }} />
                          {p.texto_max && <div style={{ fontSize: 11, color: '#8a96aa', marginTop: 2 }}>Máx. {p.texto_max} caracteres cada.</div>}
                          {longos.length > 0 && <div style={{ fontSize: 12, color: '#f87171', marginTop: 2 }}>Demasiado longos: {longos.join(', ')}</div>}
                        </div>
                      );
                    })()}
                    <textarea value={l.notas} onChange={e => alterar(l.key, { notas: e.target.value })} maxLength={1000} rows={2}
                      placeholder={p.textos_por_unidade ? 'Notas para todas as unidades: cor, fonte, tamanho…' : 'Notas de personalização: cores, nomes, texto, o que for possível personalizar…'}
                      style={{ ...c.input, marginTop: 8, resize: 'vertical' }} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 13 }}>
                      <span style={{ color: '#94a3b8' }}>Custo {eur(r?.total_cents)} · PVP {eur(r?.pvp_total_cents)}</span>
                      <span style={{ color: (r?.lucro_cents ?? 0) >= 0 ? '#4ade80' : '#f87171', fontWeight: 700 }}>Lucro {eur(r?.lucro_cents)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Catálogo */}
          <div style={c.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <h3 style={{ ...c.h3, margin: 0 }}>📚 Catálogo ({produtos.length})</h3>
              <input value={pesquisa} onChange={e => setPesquisa(e.target.value)} placeholder="Procurar por nome ou código" style={{ ...c.input, maxWidth: 260 }} />
            </div>
            {!produtos.length && <p style={{ ...c.muted, margin: 0 }}>Ainda não há peças disponíveis no teu catálogo.</p>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12 }}>
              {visiveis.map(p => (
                <div key={p.id} style={{ background: '#0f172a', borderRadius: 12, border: `1px solid ${p.exclusivo ? '#854d0e' : '#1e293b'}`, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ aspectRatio: '1', background: '#111827' }}>
                    {p.imagem && <img src={p.imagem} alt={p.nome} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  </div>
                  <div style={{ padding: 10, flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 11, color: '#60a5fa', fontWeight: 700 }}>{p.codigo}{p.exclusivo && ' · ⭐ Exclusivo'}</div>
                    <div style={{ fontSize: 13, fontWeight: 700, flex: 1 }}>{p.nome}</div>
                    {p.textos_por_unidade && <div style={{ fontSize: 11, color: '#fbbf24' }}>✍️ Com {p.texto_label.toLowerCase()} por unidade</div>}
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>PVP {eur(p.pvp_cents)}</div>
                    <div style={{ fontSize: 13, color: '#4ade80', fontWeight: 700 }}>
                      Tu pagas {eur(precoBaseParceiro(p.pvp_cents, rev!.desconto_percent, p.preco_parceiro_cents))}
                    </div>
                    <button onClick={() => adicionar(p)} style={{ ...c.btn, padding: '7px 10px', marginTop: 4 }}>Adicionar</button>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* Resumo */}
        <div style={{ position: 'sticky', top: 20 }}>
          <div style={c.card}>
            <h3 style={c.h3}>💶 Resumo</h3>
            <Linha2 l="PVP recomendado total" v={eur(resumo.pvp_total_cents)} />
            <Linha2 l="Peças (preço de parceiro)" v={eur(resumo.subtotal_sem_codigo_cents)} />
            {resumo.desconto_codigo_cents > 0 && <Linha2 l={`Código ${codigo?.codigo}`} v={`−${eur(resumo.desconto_codigo_cents)}`} cor="#fbbf24" />}
            <Linha2 l="Portes" v={resumo.portes_cents ? eur(resumo.portes_cents) : linhas.length ? 'Grátis' : '—'} cor={resumo.portes_cents ? undefined : '#4ade80'} />
            {resumo.falta_para_portes_gratis_cents != null && resumo.falta_para_portes_gratis_cents > 0 && (
              <p style={{ fontSize: 12, color: '#93c5fd', margin: '4px 0 8px' }}>
                Faltam {eur(resumo.falta_para_portes_gratis_cents)} para portes grátis{rev!.pagamentos.includes('pronto') ? ' (ou escolhe pronto pagamento)' : ''}.
              </p>
            )}
            <div style={{ borderTop: '1px solid #334155', margin: '10px 0' }} />
            <Linha2 l="Vais gastar" v={eur(resumo.total_cents)} forte />
            <Linha2 l="Lucro com o PVP recomendado" v={eur(resumo.lucro_cents)} forte cor={resumo.lucro_cents >= 0 ? '#4ade80' : '#f87171'} />
            <Linha2 l="Margem sobre o PVP" v={`${resumo.margem_percent}%`} />

            <div style={{ marginTop: 16 }}>
              <label style={lbl}>Código de campanha</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input value={codigoTxt} onChange={e => setCodigoTxt(e.target.value)} onKeyDown={e => e.key === 'Enter' && aplicarCodigo()} style={{ ...c.input, textTransform: 'uppercase' }} />
                <button onClick={() => aplicarCodigo()} style={c.ghost}>Aplicar</button>
              </div>
              {msgCodigo && <p style={{ fontSize: 12, color: codigo ? '#fbbf24' : '#f87171', margin: '6px 0 0' }}>{msgCodigo}</p>}
            </div>

            <div style={{ marginTop: 16 }}>
              <label style={lbl}>Pagamento</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {rev!.pagamentos.map(p => (
                  <button key={p} onClick={() => setPrazo(p)}
                    style={{ ...c.ghost, background: prazo === p ? '#1d4ed8' : 'transparent', color: prazo === p ? '#fff' : '#94a3b8', borderColor: prazo === p ? '#1d4ed8' : '#334155' }}>
                    {prazoLabel(p)}
                  </button>
                ))}
              </div>
              {prazo === 'pronto' && <p style={{ fontSize: 12, color: '#8a96aa', margin: '6px 0 0' }}>Portes grátis. No fim pagas por MB WAY, referência Multibanco ou cartão.</p>}
            </div>

            <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={lbl}>Envio</label>
              <input placeholder="Nome / loja" value={morada.nome} onChange={e => setMorada({ ...morada, nome: e.target.value })} style={c.input} />
              <input placeholder="Morada" value={morada.morada} onChange={e => setMorada({ ...morada, morada: e.target.value })} style={c.input} />
              <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 6 }}>
                <input placeholder="Cód. postal" value={morada.codigo_postal} onChange={e => setMorada({ ...morada, codigo_postal: e.target.value })} style={c.input} />
                <input placeholder="Cidade" value={morada.cidade} onChange={e => setMorada({ ...morada, cidade: e.target.value })} style={c.input} />
              </div>
              <input placeholder="Telefone" value={morada.telefone} onChange={e => setMorada({ ...morada, telefone: e.target.value })} style={c.input} />
              <input placeholder="NIF" value={nif} onChange={e => setNif(e.target.value)} style={c.input} />
              <textarea placeholder="Notas para a pp3d (opcional)" value={notas} onChange={e => setNotas(e.target.value)} rows={2} maxLength={2000} style={{ ...c.input, resize: 'vertical' }} />
            </div>

            {erro && <p style={{ color: '#f87171', fontSize: 13, margin: '12px 0 0' }}>{erro}</p>}

            {!modoProposta ? (
              <>
                <button onClick={() => encomendar('encomendar')} disabled={aEnviar || !linhas.length}
                  style={{ ...c.btn, width: '100%', marginTop: 14, padding: 13, opacity: aEnviar || !linhas.length ? 0.6 : 1 }}>
                  {aEnviar ? 'A enviar…' : prazo === 'pronto' ? `Encomendar e pagar ${eur(resumo.total_cents)}` : `Encomendar (${prazoLabel(prazo)})`}
                </button>
                <button onClick={() => { setModoProposta(true); setErro(''); }} disabled={!linhas.length}
                  style={{ ...c.ghost, width: '100%', marginTop: 8, padding: 11, fontSize: 13, color: '#fbbf24', borderColor: '#854d0e', opacity: linhas.length ? 1 : 0.6 }}>
                  💬 Pedir proposta em vez de encomendar
                </button>
              </>
            ) : (
              <div style={{ marginTop: 14 }}>
                <label style={lbl}>O que pretendes da pp3d?</label>
                <textarea value={mensagemProposta} onChange={e => setMensagemProposta(e.target.value)} rows={4} maxLength={3000} autoFocus
                  placeholder="Ex.: Para 50 unidades conseguem melhor preço? / Dá para fazer a peça PP-003 em dourado?"
                  style={{ ...c.input, resize: 'vertical' }} />
                <button onClick={() => encomendar('proposta')} disabled={aEnviar}
                  style={{ ...c.btn, width: '100%', marginTop: 8, padding: 12, background: '#b45309' }}>
                  {aEnviar ? 'A enviar…' : 'Enviar pedido de proposta'}
                </button>
                <button onClick={() => setModoProposta(false)} style={{ ...c.ghost, width: '100%', marginTop: 6 }}>Voltar</button>
                <p style={{ fontSize: 12, color: '#8a96aa', margin: '8px 0 0' }}>Não é uma encomenda: a pp3d responde e tu decides se aceitas.</p>
              </div>
            )}

            <div style={{ borderTop: '1px solid #334155', margin: '16px 0 12px' }} />
            <label style={lbl}>Guardar para continuar depois</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input value={rascunhoNome} onChange={e => setRascunhoNome(e.target.value)} placeholder="Nome do rascunho" style={c.input} />
              <button onClick={guardarRascunho} style={c.ghost}>💾 Guardar</button>
            </div>
            {msgRascunho && <p style={{ fontSize: 12, color: '#93c5fd', margin: '6px 0 0' }}>{msgRascunho}</p>}
            {(rascunhoId || linhas.length > 0) && (
              <button onClick={novaEncomenda} style={{ ...c.ghost, width: '100%', marginTop: 8 }}>Limpar e começar outra</button>
            )}
          </div>
        </div>
      </div>
      </>}
    </div>
  );
}

const lbl = { display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#8a96aa', marginBottom: 6 } as const;

function Info({ titulo, valor, cor }: { titulo: string; valor: string; cor: string }) {
  return (
    <div style={{ padding: 16, background: '#1e293b', borderRadius: 14, border: '1px solid #334155' }}>
      <div style={{ fontSize: 10, color: '#8a96aa', fontWeight: 700, letterSpacing: '0.08em' }}>{titulo}</div>
      <div style={{ fontSize: 14, fontWeight: 700, color: cor, marginTop: 6 }}>{valor}</div>
    </div>
  );
}

function Linha2({ l, v, cor, forte }: { l: string; v: string; cor?: string; forte?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: forte ? 15 : 13, fontWeight: forte ? 800 : 500, color: cor ?? (forte ? '#f1f5f9' : '#cbd5e1'), padding: '3px 0' }}>
      <span style={{ color: forte ? '#f1f5f9' : '#94a3b8' }}>{l}</span><span>{v}</span>
    </div>
  );
}
