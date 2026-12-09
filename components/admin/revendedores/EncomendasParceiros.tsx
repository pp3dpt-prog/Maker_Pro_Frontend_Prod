'use client';
// Admin: encomendas de parceiros — estado (rececionada, faturada, suspensa, cancelada, em preparação,
// enviada, entregue), envio previsto, fatura, rastreio e resposta a pedidos de proposta.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { s, eur } from '@/app/admin/loja/_ui';
import { apagarEncomendaLoja } from '@/lib/admin/apagar';
import { ESTADOS_ADMIN, ESTADOS_PARCEIRO, prazoLabel, type Mensagem } from '@/lib/revendedores';

type Item = { id: string; nome: string; cor: string | null; quantidade: number; preco_cents: number | null; pvp_cents: number | null; notas: string | null; personalizacao?: any };
type Enc = {
  id: string; numero: number; created_at: string; estado: string; estado_motivo: string | null; revendedor_id: string;
  total_cents: number; portes_cents: number | null; pvp_total_cents: number | null; desconto_cents: number | null; codigo_usado: string | null;
  prazo_pagamento: string | null; data_vencimento: string | null; envio_previsto: string | null; data_envio: string | null; pago_em: string | null;
  fatura_path: string | null; fatura_nome: string | null; notas: string | null; mensagens: Mensagem[] | null; morada_envio: any; nif: string | null;
  codigo_rastreio: string | null; transportadora: string | null; url_rastreio: string | null;
  metodo_pago: string | null; lembretes: string[] | null;
  prod_loja_encomenda_itens: Item[];
};
const METODO: Record<string, string> = { mbway: 'MB WAY', multibanco: 'Multibanco', cartao: 'cartão', manual: 'manual' };

async function api(method: string, body?: unknown, qs = '') {
  const res = await fetch(`/api/admin/revendedores/encomendas${qs}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Erro.');
  return json;
}
const data = (d: string | null) => (d ? new Date(d).toLocaleDateString('pt-PT') : '—');
const badge = (estado: string) => {
  const e = ESTADOS_PARCEIRO[estado] ?? { label: estado, cor: '#94a3b8' };
  return <span style={s.badge(`${e.cor}22`, e.cor)}>{e.label}</span>;
};

export default function EncomendasParceiros() {
  const [lista, setLista] = useState<Enc[]>([]);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [contactos, setContactos] = useState<Record<string, Contacto>>({});
  const [filtro, setFiltro] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [aCarregar, setACarregar] = useState(true);

  const carregar = useCallback(async () => {
    try {
      const j = await api('GET', undefined, filtro ? `?estado=${filtro}` : '');
      setLista(j.encomendas); setNomes(j.nomes); setContactos(j.contactos ?? {}); setErro('');
    } catch (e: any) { setErro(e.message); }
    setACarregar(false);
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);

  const contagem = (e: string) => lista.filter(x => x.estado === e).length;

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <select value={filtro} onChange={e => setFiltro(e.target.value)} style={{ ...s.input, width: 'auto' }}>
          <option value="">Todos os estados</option>
          {Object.entries(ESTADOS_PARCEIRO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        {!filtro && contagem('proposta') > 0 && <span style={s.badge('rgba(251,191,36,0.18)', '#fbbf24')}>{contagem('proposta')} proposta(s) por responder</span>}
        {!filtro && contagem('submetida') > 0 && <span style={s.badge('rgba(148,163,184,0.18)', '#cbd5e1')}>{contagem('submetida')} por rececionar</span>}
      </div>
      {erro && <p style={{ color: '#f87171' }}>{erro}</p>}
      {aCarregar ? <p style={{ color: '#8a96aa' }}>A carregar…</p> : !lista.length ? (
        <div style={s.card}><p style={{ margin: 0, color: '#8a96aa' }}>Sem encomendas de parceiros.</p></div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {lista.map(e => (
            <div key={e.id} style={{ ...s.card, padding: 18, borderColor: e.estado === 'proposta' ? '#854d0e' : '#1e293b' }}>
              <div onClick={() => setAberta(aberta === e.id ? null : e.id)}
                style={{ display: 'grid', gridTemplateColumns: '70px 1fr 160px 120px 110px 20px', gap: 12, alignItems: 'center', cursor: 'pointer' }}>
                <strong>#{e.numero}</strong>
                <div>
                  <div style={{ fontSize: 14 }}>{nomes[e.revendedor_id] ?? '—'}</div>
                  <div style={{ fontSize: 11, color: '#8a96aa' }}>
                    {new Date(e.created_at).toLocaleString('pt-PT')} · {prazoLabel(e.prazo_pagamento)}
                    {e.envio_previsto && !e.data_envio && ` · envio prev. ${data(e.envio_previsto)}`}
                    {e.data_vencimento && ` · vence ${data(e.data_vencimento)}`}
                  </div>
                </div>
                {badge(e.estado)}
                <strong>{eur(e.total_cents)}</strong>
                <span style={{ fontSize: 12, color: e.pago_em ? '#4ade80' : e.data_vencimento && e.data_vencimento < new Date().toISOString().slice(0, 10) ? '#f87171' : '#8a96aa' }}>
                  {e.fatura_path ? '🧾 ' : ''}{e.pago_em ? `paga${e.metodo_pago ? ` · ${METODO[e.metodo_pago] ?? e.metodo_pago}` : ''}` : e.data_vencimento && e.data_vencimento < new Date().toISOString().slice(0, 10) ? 'vencida' : 'por pagar'}
                </span>
                <span style={{ color: '#8a96aa' }}>{aberta === e.id ? '▴' : '▾'}</span>
              </div>
              {aberta === e.id && <Detalhe enc={e} contacto={contactos[e.revendedor_id]} onAtualizado={carregar} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type Contacto = { nome?: string; telefone?: string; email?: string; morada?: string; codigo_postal?: string; cidade?: string;
  _fat?: { usar: string; nome: string; morada: string; codigo_postal: string; cidade: string; nif: string } };

function Detalhe({ enc, contacto, onAtualizado }: { enc: Enc; contacto?: Contacto; onAtualizado: () => void }) {
  const [estado, setEstado] = useState(ESTADOS_ADMIN.includes(enc.estado as any) ? enc.estado : '');
  const [motivo, setMotivo] = useState(enc.estado_motivo ?? '');
  const [envioPrev, setEnvioPrev] = useState(enc.envio_previsto ?? '');
  const [rastreio, setRastreio] = useState({ codigo: enc.codigo_rastreio ?? '', transportadora: enc.transportadora ?? '', url: enc.url_rastreio ?? '' });
  const [avisar, setAvisar] = useState(true);
  const [resposta, setResposta] = useState('');
  const [novoTotal, setNovoTotal] = useState((enc.total_cents / 100).toFixed(2));
  const [msg, setMsg] = useState<{ erro: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const emProposta = enc.estado === 'proposta' || enc.estado === 'proposta_respondida';
  const m = enc.morada_envio ?? {};

  async function guardar(extra: Record<string, unknown>) {
    setBusy(true); setMsg(null);
    try { await api('PATCH', { id: enc.id, avisar, ...extra }); setMsg({ erro: false, t: 'Guardado.' }); onAtualizado(); }
    catch (e: any) { setMsg({ erro: true, t: e.message }); }
    setBusy(false);
  }

  async function carregarFatura(file: File | undefined) {
    if (!file) return;
    setBusy(true); setMsg(null);
    try {
      const prep = await api('POST', { acao: 'preparar_fatura', id: enc.id, nome: file.name, tamanho: file.size });
      const { error } = await supabase.storage.from(prep.bucket).uploadToSignedUrl(prep.path, prep.token, file, { contentType: file.type || 'application/pdf' });
      if (error) throw new Error(`Falhou o envio: ${error.message}`);
      const r = await api('POST', { acao: 'confirmar_fatura', id: enc.id, path: prep.path, nome: file.name });
      setMsg({ erro: false, t: `Fatura associada${r.estado === 'faturada' ? ' — estado passou a Faturada' : ''}.` });
      onAtualizado();
    } catch (e: any) { setMsg({ erro: true, t: e.message }); }
    setBusy(false);
  }

  return (
    <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid #1e293b', display: 'grid', gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr)', gap: 20 }}>
      {/* Esquerda: pedido */}
      <div>
        {enc.prod_loja_encomenda_itens.map(i => (
          <div key={i.id} style={{ padding: '6px 0', borderBottom: '1px solid #0a1120', fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
              <span>{i.quantidade}× {i.nome}{i.cor ? ` (${i.cor})` : ''}</span>
              <span>{eur((i.preco_cents ?? 0) * i.quantidade)} <span style={{ color: '#64748b' }}>(PVP {eur((i.pvp_cents ?? 0) * i.quantidade)})</span></span>
            </div>
{Array.isArray(i.personalizacao?.textos) && i.personalizacao.textos.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                    <span style={{ fontSize: 11, color: '#8a96aa', marginRight: 2 }}>{i.personalizacao.texto_label ?? 'Nome'}s:</span>
                    {i.personalizacao.textos.map((x: string, k: number) => (
                      <span key={k} style={{ fontSize: 12, padding: '1px 8px', borderRadius: 6, background: '#0a1120', color: '#e2e8f0' }}>{x}</span>
                    ))}
                  </div>
                )}
                {i.notas && <div style={{ color: '#fbbf24', whiteSpace: 'pre-wrap' }}>📝 {i.notas}</div>}
            {Array.isArray(i.personalizacao?.textos) && i.personalizacao.textos.length > 0 && (
              <button style={{ ...s.btnGhost, padding: '3px 8px', fontSize: 11, marginTop: 4 }}
                onClick={() => navigator.clipboard?.writeText(i.personalizacao.textos.join('\n'))}>Copiar lista</button>
            )}
          </div>
        ))}
        <p style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.7 }}>
          Portes {enc.portes_cents ? eur(enc.portes_cents) : 'grátis'}{enc.codigo_usado ? ` · código ${enc.codigo_usado} (−${eur(enc.desconto_cents ?? 0)})` : ''}
          {' · '}Total <strong style={{ color: '#f1f5f9' }}>{eur(enc.total_cents)}</strong>{enc.pvp_total_cents != null && ` · PVP ${eur(enc.pvp_total_cents)}`}<br />
          Pagamento: <strong>{prazoLabel(enc.prazo_pagamento)}</strong>{enc.pago_em && ` · pago a ${data(enc.pago_em)}${enc.metodo_pago ? ` (${METODO[enc.metodo_pago] ?? enc.metodo_pago})` : ''}`}
          {!!enc.lembretes?.length && ` · lembretes enviados: ${enc.lembretes.join(', ')}`}
          {enc.data_envio && ` · enviada a ${data(enc.data_envio)}`}{enc.data_vencimento && ` · vence a ${data(enc.data_vencimento)}`}<br />
          Envio: {m.nome}, {m.morada}, {m.codigo_postal} {m.cidade}{m.telefone ? ` · ${m.telefone}` : ''}{enc.nif ? ` · NIF ${enc.nif}` : ''}
          {contacto?.nome && (<><br />Contacto: <strong>{contacto.nome}</strong>
            {contacto.telefone && <> · <a href={`tel:${contacto.telefone.replace(/\s/g, '')}`} style={{ color: '#60a5fa' }}>{contacto.telefone}</a></>}
            {contacto.email && <> · <a href={`mailto:${contacto.email}`} style={{ color: '#60a5fa' }}>{contacto.email}</a></>}
            {contacto.morada && ` · ${[contacto.morada, [contacto.codigo_postal, contacto.cidade].filter(Boolean).join(' ')].filter(Boolean).join(', ')}`}</>)}
          {contacto?._fat?.morada && (<><br />Faturação{contacto._fat.usar === 'envio' ? ' (= entrega)' : contacto._fat.usar === 'contacto' ? ' (= contacto)' : ''}: {[contacto._fat.nome, contacto._fat.morada, [contacto._fat.codigo_postal, contacto._fat.cidade].filter(Boolean).join(' ')].filter(Boolean).join(', ')}{contacto._fat.nif ? ` · NIF ${contacto._fat.nif}` : ''}</>)}
        </p>
        {enc.notas && <p style={{ fontSize: 13, color: '#fbbf24', whiteSpace: 'pre-wrap' }}>📝 {enc.notas}</p>}

        {/* Proposta */}
        {((enc.mensagens ?? []).length > 0 || emProposta) && (
          <div style={{ background: '#0a1120', borderRadius: 12, padding: 14, marginTop: 10 }}>
            <label style={s.label}>Proposta</label>
            {(enc.mensagens ?? []).map((x, i) => (
              <div key={i} style={{ marginBottom: 8, padding: '8px 12px', borderRadius: 10, background: x.de === 'pp3d' ? '#1e3a8a' : '#1e293b', fontSize: 13, whiteSpace: 'pre-wrap' }}>
                <div style={{ fontSize: 11, color: '#93c5fd' }}>{x.de === 'pp3d' ? 'pp3d' : 'Parceiro'} · {new Date(x.em).toLocaleString('pt-PT')}</div>
                {x.texto}
                {x.de === 'pp3d' && x.total_cents != null && <div style={{ fontWeight: 700, color: '#fbbf24' }}>Total proposto: {eur(x.total_cents)}</div>}
              </div>
            ))}
            {emProposta && (
              <>
                <textarea style={{ ...s.input, marginTop: 6 }} rows={3} value={resposta} onChange={e => setResposta(e.target.value)} placeholder="Resposta ao parceiro…" />
                <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
                  <label style={{ fontSize: 12, color: '#8a96aa' }}>Total (€, com portes)</label>
                  <input style={{ ...s.input, width: 110 }} value={novoTotal} inputMode="decimal" onChange={e => setNovoTotal(e.target.value)} />
                  <button disabled={busy || !resposta.trim()} style={s.btn}
                    onClick={() => guardar({ resposta, total_cents: Math.round(Number(novoTotal.replace(',', '.')) * 100) })}>Responder</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Direita: gestão */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <label style={s.label}>Estado</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <select style={s.input} value={estado} onChange={e => setEstado(e.target.value)}>
              <option value="">{ESTADOS_PARCEIRO[enc.estado]?.label ?? enc.estado} (atual)</option>
              {ESTADOS_ADMIN.filter(x => x !== enc.estado).map(x => <option key={x} value={x}>{ESTADOS_PARCEIRO[x].label}</option>)}
            </select>
          </div>
          {(estado === 'suspensa' || estado === 'cancelada' || ((enc.estado === 'suspensa' || enc.estado === 'cancelada') && !estado)) && (
            <input style={{ ...s.input, marginTop: 6 }} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder={estado === 'suspensa' ? 'Motivo da suspensão (obrigatório)' : 'Motivo'} />
          )}
          {estado === 'enviada' && !enc.data_envio && enc.prazo_pagamento !== 'pronto' && (
            <p style={{ fontSize: 12, color: '#93c5fd', margin: '6px 0 0' }}>O prazo de pagamento ({prazoLabel(enc.prazo_pagamento)}) começa hoje.</p>
          )}
        </div>
        <div>
          <label style={s.label}>Prazo estimado até ao envio</label>
          <input type="date" style={s.input} value={envioPrev} onChange={e => setEnvioPrev(e.target.value)} />
        </div>
        <div>
          <label style={s.label}>Rastreio</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <input style={s.input} placeholder="Transportadora" value={rastreio.transportadora} onChange={e => setRastreio({ ...rastreio, transportadora: e.target.value })} />
            <input style={s.input} placeholder="Código" value={rastreio.codigo} onChange={e => setRastreio({ ...rastreio, codigo: e.target.value })} />
          </div>
          <input style={{ ...s.input, marginTop: 6 }} placeholder="Link de rastreio" value={rastreio.url} onChange={e => setRastreio({ ...rastreio, url: e.target.value })} />
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: '#cbd5e1' }}>
          <input type="checkbox" checked={avisar} onChange={e => setAvisar(e.target.checked)} /> Avisar o parceiro por email
        </label>
        <button disabled={busy} style={s.btn} onClick={() => {
          const extra: Record<string, unknown> = {};
          if (estado) extra.estado = estado;
          if (estado || enc.estado === 'suspensa' || enc.estado === 'cancelada') extra.motivo = motivo;
          if ((envioPrev || null) !== (enc.envio_previsto || null)) extra.envio_previsto = envioPrev || null;
          if (rastreio.codigo !== (enc.codigo_rastreio ?? '') || rastreio.transportadora !== (enc.transportadora ?? '') || rastreio.url !== (enc.url_rastreio ?? '')) extra.rastreio = rastreio;
          guardar(extra);
        }}>Guardar alterações</button>

        {!enc.pago_em && !['proposta', 'proposta_respondida', 'cancelada'].includes(enc.estado) && (
          <button disabled={busy} style={{ ...s.btnGhost, color: '#4ade80', borderColor: 'rgba(74,222,128,0.4)' }}
            onClick={() => { if (confirm(`Marcar a encomenda #${enc.numero} como paga (${eur(enc.total_cents)})?`)) guardar({ marcar_pago: true }); }}>
            ✓ Marcar como paga (pagamento recebido por fora)
          </button>
        )}

        <div style={{ borderTop: '1px solid #1e293b', paddingTop: 12 }}>
          <label style={s.label}>Fatura</label>
          {enc.fatura_nome && (
            <a href={`/api/parceiros/encomendas/fatura?id=${enc.id}`} style={{ ...s.btnGhost, marginBottom: 8 }}>⬇ {enc.fatura_nome}</a>
          )}
          <label style={{ ...s.btnGhost, cursor: busy ? 'wait' : 'pointer' }}>
            {enc.fatura_nome ? 'Substituir fatura' : '📤 Carregar fatura (PDF)'}
            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.xml" hidden disabled={busy} onChange={e => carregarFatura(e.target.files?.[0])} />
          </label>
        </div>
        {msg && <p style={{ fontSize: 13, margin: 0, color: msg.erro ? '#f87171' : '#4ade80' }}>{msg.t}</p>}

        <div style={{ borderTop: '1px solid #1e293b', paddingTop: 12 }}>
          <button style={s.btnDanger} disabled={busy}
            onClick={async () => { if (await apagarEncomendaLoja({ id: enc.id, numero: enc.numero, revendedor_id: enc.revendedor_id })) onAtualizado(); }}>
            🗑 Apagar encomenda (teste / engano)
          </button>
        </div>
      </div>
    </div>
  );
}
