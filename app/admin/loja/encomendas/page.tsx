'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabaseClient';
import { s, eur } from '../_ui';
import { apagarEncomendaLoja } from '@/lib/admin/apagar';

const ESTADOS = ['orcamento', 'aguarda_pagamento', 'pendente', 'confirmado', 'pago', 'enviado', 'entregue', 'cancelado'];

const estadoCor: Record<string, [string, string]> = {
  orcamento: ['rgba(251,191,36,0.18)', '#fbbf24'],
  aguarda_pagamento: ['rgba(96,165,250,0.18)', '#60a5fa'],
  pendente: ['rgba(148,163,184,0.18)', '#94a3b8'],
  confirmado: ['rgba(45,212,191,0.18)', '#2dd4bf'],
  pago: ['rgba(52,211,153,0.18)', '#34d399'],
  enviado: ['rgba(167,139,250,0.18)', '#a78bfa'],
  entregue: ['rgba(52,211,153,0.28)', '#6ee7b7'],
  cancelado: ['rgba(248,113,113,0.18)', '#f87171'],
};

interface Encomenda {
  id: string; numero: number; created_at: string; estado: string; entrega: string | null;
  total_cents: number; portes_cents: number | null; metodo_pagamento: string | null;
  morada_envio: any; nif: string | null; user_id: string | null; payment_ref: string | null;
  codigo_usado?: string | null; desconto_cents?: number | null;
  revendedor_id?: string | null; prazo_pagamento?: string | null; data_vencimento?: string | null;
  pvp_total_cents?: number | null; notas?: string | null;
}
interface Item { id: string; nome: string; cor: string | null; cor_secundaria: string | null; cor_terciaria: string | null; tamanho: string | null; preco_cents: number | null; quantidade: number; personalizacao: any; notas?: string | null; pvp_cents?: number | null; }

export default function EncomendasAdminPage() {
  const [encomendas, setEncomendas] = useState<Encomenda[]>([]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [filtro, setFiltro] = useState('todos');
  const [loading, setLoading] = useState(true);
  const [expandido, setExpandido] = useState<string | null>(null);
  const [itens, setItens] = useState<Record<string, Item[]>>({});
  const [totalEdit, setTotalEdit] = useState('');
  const [portesEdit, setPortesEdit] = useState('');
  const [linkPagamento, setLinkPagamento] = useState('');
  const [busy, setBusy] = useState(false);

  const fetchEncomendas = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('prod_loja_encomendas').select('*').is('revendedor_id', null).order('created_at', { ascending: false });
    if (filtro !== 'todos') q = q.eq('estado', filtro);
    const { data } = await q;
    const encs = (data ?? []) as Encomenda[];
    setEncomendas(encs);

    const ids = [...new Set(encs.map(e => e.user_id).filter(Boolean))] as string[];
    if (ids.length) {
      const { data: perfis } = await supabase.from('prod_perfis').select('id, email').in('id', ids);
      const map: Record<string, string> = {};
      (perfis ?? []).forEach((p: any) => { map[p.id] = p.email; });
      setEmails(map);
    }
    setLoading(false);
  }, [filtro]);

  useEffect(() => { fetchEncomendas(); }, [fetchEncomendas]);

  async function abrir(enc: Encomenda) {
    if (expandido === enc.id) { setExpandido(null); return; }
    setExpandido(enc.id);
    setLinkPagamento('');
    setTotalEdit(((enc.total_cents ?? 0) / 100).toString());
    setPortesEdit(((enc.portes_cents ?? 0) / 100).toString());
    if (!itens[enc.id]) {
      const { data } = await supabase.from('prod_loja_encomenda_itens').select('*').eq('encomenda_id', enc.id);
      setItens(prev => ({ ...prev, [enc.id]: (data ?? []) as Item[] }));
    }
  }

  async function mudarEstado(enc: Encomenda, estado: string) {
    const { error } = await supabase.from('prod_loja_encomendas').update({ estado }).eq('id', enc.id);
    if (!error) setEncomendas(prev => prev.map(e => e.id === enc.id ? { ...e, estado } : e));
  }

  async function guardarValor(enc: Encomenda) {
    const toCents = (v: string) => Math.round((parseFloat(v.replace(',', '.')) || 0) * 100);
    const total = toCents(totalEdit), portes = toCents(portesEdit);
    const { error } = await supabase.from('prod_loja_encomendas').update({ total_cents: total, portes_cents: portes }).eq('id', enc.id);
    if (!error) setEncomendas(prev => prev.map(e => e.id === enc.id ? { ...e, total_cents: total, portes_cents: portes } : e));
  }

  async function gerarLink(enc: Encomenda) {
    setBusy(true); setLinkPagamento('');
    try {
      const res = await fetch('/api/admin/loja/gerar-pagamento', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encomenda_id: enc.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erro');
      setLinkPagamento(data.url);
      setEncomendas(prev => prev.map(e => e.id === enc.id ? { ...e, estado: 'aguarda_pagamento' } : e));
    } catch (e: any) {
      setLinkPagamento('ERRO: ' + (e.message ?? ''));
    } finally { setBusy(false); }
  }

  async function descarregarStl(path: string) {
    try {
      const res = await fetch('/api/admin/loja/stl-url', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erro');
      window.open(data.url, '_blank');
    } catch (e: any) {
      alert('Erro ao obter STL: ' + (e.message ?? ''));
    }
  }

  function badge(estado: string) {
    const [bg, c] = estadoCor[estado] ?? estadoCor.pendente;
    return s.badge(bg, c);
  }

  return (
    <div style={s.page}>
      <div style={s.wrap}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
          <h1 style={s.h1}>Encomendas</h1>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Link href="/admin/revendedores?aba=encomendas" style={s.btnGhost}>🤝 Encomendas de parceiros</Link>
            <select value={filtro} onChange={e => setFiltro(e.target.value)} style={{ ...s.input, width: 'auto', padding: '8px 12px' }}>
              <option value="todos">Todos os estados</option>
              {ESTADOS.map(e => <option key={e} value={e}>{e}</option>)}
            </select>
            <Link href="/admin/loja" style={s.btnGhost}>← Produtos</Link>
          </div>
        </div>

        {loading ? <p style={{ color: '#8a96aa' }}>A carregar…</p> : encomendas.length === 0 ? (
          <div style={{ ...s.card, color: '#8a96aa', textAlign: 'center' }}>Sem encomendas.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {encomendas.map(enc => {
              const aberto = expandido === enc.id;
              const lista = itens[enc.id] ?? [];
              const ehOrcamento = enc.estado === 'orcamento' || enc.estado === 'aguarda_pagamento';
              return (
                <div key={enc.id} style={s.card}>
                  <div onClick={() => abrir(enc)} style={{ display: 'grid', gridTemplateColumns: '80px 1fr 140px 110px 130px 24px', gap: 12, alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontWeight: 800, color: '#f1f5f9' }}>#{enc.numero}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, color: '#cbd5e1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{emails[enc.user_id ?? ''] ?? enc.morada_envio?.nome ?? '—'}</div>
                      <div style={{ fontSize: 11, color: '#8a96aa' }}>{new Date(enc.created_at).toLocaleString('pt-PT')}</div>
                    </div>
                    <span style={badge(enc.estado)}>{enc.estado}</span>
                    <span style={{ fontWeight: 700, color: '#f1f5f9' }}>{eur(enc.total_cents)}</span>
                    <span style={{ fontSize: 12, color: ehOrcamento ? '#fbbf24' : enc.revendedor_id ? '#60a5fa' : '#64748b' }}>{ehOrcamento ? 'orçamento' : enc.revendedor_id ? `🤝 parceiro · ${enc.prazo_pagamento === 'pronto' ? 'pronto' : `${enc.prazo_pagamento} dias`}` : (enc.metodo_pagamento ?? '—')}{enc.codigo_usado ? ` · 🎟️ ${enc.codigo_usado}` : ''}</span>
                    <span style={{ color: '#8a96aa', textAlign: 'center' }}>{aberto ? '▴' : '▾'}</span>
                  </div>

                  {aberto && (
                    <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid #1e293b' }}>
                      {/* Itens */}
                      <div style={{ marginBottom: 16 }}>
                        {lista.map(it => (
                          <div key={it.id} style={{ padding: '4px 0' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, color: '#cbd5e1' }}>
                              <span>
                                {it.quantidade}× {it.nome}{it.cor || it.cor_secundaria || it.cor_terciaria || it.tamanho ? ` (${[it.cor, it.cor_secundaria, it.cor_terciaria, it.tamanho].filter(Boolean).join(' / ')})` : ''}{it.personalizacao ? ' ✨ personalizado' : ''}
                                {(it.personalizacao?.stl_path || it.personalizacao?.stl_url) && (
                                  <button onClick={() => descarregarStl(it.personalizacao.stl_path || it.personalizacao.stl_url)} style={{ marginLeft: 10, background: 'rgba(96,165,250,0.15)', border: '1px solid rgba(96,165,250,0.3)', color: '#60a5fa', borderRadius: 6, padding: '2px 8px', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                                    ⬇ STL
                                  </button>
                                )}
                              </span>
                              <span>{it.preco_cents == null ? 'a orçamentar' : eur(it.preco_cents * it.quantidade)}</span>
                            </div>
                            {it.notas && (
                              <div style={{ marginTop: 4, fontSize: 12, color: '#fbbf24', whiteSpace: 'pre-wrap' }}>📝 {it.notas}</div>
                            )}
                            {it.personalizacao?.guia_cores && (
                              <div style={{ marginTop: 6, display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                                {(it.personalizacao.cores_patamares ?? []).map((c: string, i: number) => (
                                  <span key={i} style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 4, background: c, border: '1px solid rgba(255,255,255,0.2)', flexShrink: 0, marginTop: 1 }} title={c} />
                                ))}
                                <pre style={{ margin: 0, fontSize: 11, lineHeight: 1.6, color: '#94a3b8', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                                  {it.personalizacao.guia_cores}
                                </pre>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {enc.revendedor_id && (
                        <div style={{ fontSize: 13, color: '#cbd5e1', marginBottom: 16, padding: 12, background: '#0a1120', borderRadius: 10, lineHeight: 1.7 }}>
                          <strong style={{ color: '#60a5fa' }}>🤝 Encomenda de parceiro</strong>
                          {' · '}Pagamento: <strong>{enc.prazo_pagamento === 'pronto' ? 'pronto pagamento' : `${enc.prazo_pagamento} dias`}</strong>
                          {enc.data_vencimento && <> · vence a <strong>{new Date(enc.data_vencimento).toLocaleDateString('pt-PT')}</strong></>}
                          {enc.pvp_total_cents != null && <> · PVP total {eur(enc.pvp_total_cents)}</>}
                          {enc.notas && <div style={{ color: '#fbbf24', whiteSpace: 'pre-wrap' }}>📝 {enc.notas}</div>}
                        </div>
                      )}

                      {/* Entrega / Morada */}
                      <div style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16, lineHeight: 1.6 }}>
                        <span style={s.badge(enc.entrega === 'maos' ? 'rgba(52,211,153,0.18)' : 'rgba(96,165,250,0.18)', enc.entrega === 'maos' ? '#34d399' : '#60a5fa')}>
                          {enc.entrega === 'maos' ? '🤝 Entrega em mãos' : '📦 Envio'}
                        </span>
                        {enc.morada_envio && (
                          <span style={{ marginLeft: 10 }}>
                            {enc.morada_envio.nome}
                            {enc.entrega !== 'maos' && enc.morada_envio.morada ? `, ${enc.morada_envio.morada}, ${enc.morada_envio.codigo_postal} ${enc.morada_envio.cidade}` : ''}
                            {enc.morada_envio.telefone ? ` · ${enc.morada_envio.telefone}` : ''}{enc.nif ? ` · NIF ${enc.nif}` : ''}
                          </span>
                        )}
                      </div>

                      {/* Ações */}
                      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        <div>
                          <label style={s.label}>Estado</label>
                          <select value={enc.estado} onChange={e => mudarEstado(enc, e.target.value)} style={{ ...s.input, width: 180 }}>
                            {ESTADOS.map(e => <option key={e} value={e}>{e}</option>)}
                          </select>
                        </div>

                        <button style={{ ...s.btnDanger, marginLeft: 'auto' }}
                          onClick={async () => { if (await apagarEncomendaLoja(enc)) { setExpandido(null); fetchEncomendas(); } }}>
                          🗑 Apagar (teste / engano)
                        </button>

                        {ehOrcamento && (
                          <>
                            <div>
                              <label style={s.label}>Valor final (€)</label>
                              <input style={{ ...s.input, width: 110 }} value={totalEdit} onChange={e => setTotalEdit(e.target.value)} inputMode="decimal" />
                            </div>
                            <div>
                              <label style={s.label}>Portes (€)</label>
                              <input style={{ ...s.input, width: 90 }} value={portesEdit} onChange={e => setPortesEdit(e.target.value)} inputMode="decimal" />
                            </div>
                            <button style={s.btnGhost} onClick={() => guardarValor(enc)}>Guardar valor</button>
                            <button style={s.btn} onClick={() => gerarLink(enc)} disabled={busy}>{busy ? '…' : 'Gerar link de pagamento'}</button>
                          </>
                        )}
                      </div>

                      {linkPagamento && (
                        <div style={{ marginTop: 14 }}>
                          {linkPagamento.startsWith('ERRO') ? (
                            <p style={{ color: '#f87171', fontSize: 13 }}>{linkPagamento}</p>
                          ) : (
                            <div>
                              <p style={{ fontSize: 12, color: '#34d399', marginBottom: 6 }}>Link gerado — envia ao cliente:</p>
                              <input readOnly value={linkPagamento} onFocus={e => e.currentTarget.select()} style={{ ...s.input, fontSize: 12 }} />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
