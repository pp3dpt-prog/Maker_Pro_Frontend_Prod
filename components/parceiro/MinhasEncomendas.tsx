'use client';
// As encomendas do parceiro: número, estado, envio previsto, vencimento, fatura, rastreio
// e conversa das propostas (aceitar, pedir nova revisão, recusar).
import { useCallback, useEffect, useState } from 'react';
import { eur } from '@/lib/loja';
import { ESTADOS_PARCEIRO, prazoLabel, type Mensagem } from '@/lib/revendedores';
import PagarEncomenda from '@/components/parceiro/PagarEncomenda';

const METODO: Record<string, string> = { mbway: 'MB WAY', multibanco: 'Multibanco', cartao: 'cartão', manual: 'confirmado pela pp3d' };
const NAO_PAGAVEL = ['proposta', 'proposta_respondida', 'cancelada'];

type Item = { id: string; nome: string; cor: string | null; quantidade: number; preco_cents: number | null; pvp_cents: number | null; notas: string | null; personalizacao?: any };
type Encomenda = {
  id: string; numero: number; created_at: string; estado: string; estado_motivo: string | null;
  total_cents: number; portes_cents: number | null; pvp_total_cents: number | null; desconto_cents: number | null; codigo_usado: string | null;
  prazo_pagamento: string | null; data_vencimento: string | null; envio_previsto: string | null; data_envio: string | null; pago_em: string | null;
  fatura_nome: string | null; notas: string | null; mensagens: Mensagem[] | null; metodo_pago: string | null;
  morada_envio: { telefone?: string } | null;
  prod_parceiros_pagamentos: { id: string; metodo: string; estado: string; entidade: string | null; referencia: string | null; valor_cents: number; expira_em: string | null; created_at: string }[];
  codigo_rastreio: string | null; transportadora: string | null; url_rastreio: string | null;
  prod_loja_encomenda_itens: Item[];
};

const c = {
  card: { padding: 20, background: '#1e293b', borderRadius: 16, border: '1px solid #334155', marginBottom: 14 } as const,
  input: { width: '100%', background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: '9px 11px', color: '#f1f5f9', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' } as const,
  btn: { padding: '9px 16px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' } as const,
  ghost: { padding: '8px 12px', background: 'transparent', color: '#94a3b8', border: '1px solid #334155', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none' } as const,
  muted: { color: '#8a96aa', fontSize: 13 } as const,
};
const data = (d: string | null) => (d ? new Date(d).toLocaleDateString('pt-PT') : '—');

export default function MinhasEncomendas() {
  const [lista, setLista] = useState<Encomenda[]>([]);
  const [aCarregar, setACarregar] = useState(true);
  const [erro, setErro] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const res = await fetch('/api/parceiros/encomendas');
    const json = await res.json().catch(() => ({}));
    if (res.ok) { setLista(json.encomendas); setErro(''); } else setErro(json.error || 'Erro a carregar.');
    setACarregar(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  if (aCarregar) return <p style={c.muted}>A carregar…</p>;
  if (erro) return <p style={{ color: '#f87171' }}>{erro}</p>;
  if (!lista.length) return <div style={c.card}><p style={{ ...c.muted, margin: 0 }}>Ainda não tens encomendas nem propostas.</p></div>;

  const atencao = lista.filter(e => e.estado === 'proposta_respondida' || e.estado === 'pendente').length;
  const porPagar = lista.filter(e => !e.pago_em && e.data_vencimento && !NAO_PAGAVEL.includes(e.estado));

  return (
    <div>
      {atencao > 0 && (
        <div style={{ ...c.card, borderColor: '#854d0e', background: 'rgba(180,83,9,0.12)' }}>
          <p style={{ margin: 0, color: '#fde68a', fontSize: 14 }}>⚠️ Tens {atencao} encomenda(s) à espera de ti (proposta respondida ou pagamento por concluir).</p>
        </div>
      )}
      {porPagar.length > 0 && (
        <div style={{ ...c.card, borderColor: '#1d4ed8' }}>
          <p style={{ margin: 0, color: '#bfdbfe', fontSize: 14 }}>
            💶 Em aberto: {eur(porPagar.reduce((a, e) => a + e.total_cents, 0))} em {porPagar.length} encomenda(s) a prazo.
            Próximo vencimento: {data(porPagar.map(e => e.data_vencimento!).sort()[0])}.
          </p>
        </div>
      )}
      {lista.map(e => (
        <Cartao key={e.id} enc={e} aberta={aberta === e.id} onToggle={() => setAberta(aberta === e.id ? null : e.id)} onAtualizar={carregar} />
      ))}
    </div>
  );
}

function Cartao({ enc, aberta, onToggle, onAtualizar }: { enc: Encomenda; aberta: boolean; onToggle: () => void; onAtualizar: () => void }) {
  const est = ESTADOS_PARCEIRO[enc.estado] ?? { label: enc.estado, cor: '#94a3b8', descricao: '' };
  const [mensagem, setMensagem] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const [erro, setErro] = useState('');
  const [aPagar, setAPagar] = useState(false);
  const pagavel = !enc.pago_em && !NAO_PAGAVEL.includes(enc.estado) && enc.total_cents > 0;
  const refPendente = (enc.prod_parceiros_pagamentos ?? []).find(p => p.metodo === 'multibanco' && p.estado === 'pendente' && (!p.expira_em || new Date(p.expira_em) > new Date()));
  const emProposta = enc.estado === 'proposta' || enc.estado === 'proposta_respondida';
  const msgs = enc.mensagens ?? [];

  async function acao(nome: 'aceitar' | 'responder' | 'recusar') {
    setErro('');
    if (nome === 'responder' && !mensagem.trim()) { setErro('Escreve a tua mensagem.'); return; }
    if (nome === 'recusar' && !confirm('Recusar esta proposta? A encomenda fica cancelada.')) return;
    setAEnviar(true);
    try {
      const res = await fetch('/api/parceiros/encomendas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: enc.id, acao: nome, mensagem }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Erro.');
      setMensagem('');
      if (json.pagar) { setAPagar(true); setAEnviar(false); return; }
      onAtualizar();
    } catch (e: any) { setErro(e.message); }
    setAEnviar(false);
  }

  return (
    <div style={{ ...c.card, borderColor: enc.estado === 'proposta_respondida' || enc.estado === 'pendente' ? '#b45309' : '#334155' }}>
      <div onClick={onToggle} style={{ display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer', flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800, fontSize: 16 }}>Nº {enc.numero}</div>
        <span style={{ padding: '4px 12px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: `${est.cor}22`, color: est.cor }}>{est.label}</span>
        <div style={{ ...c.muted, flex: 1 }}>
          {data(enc.created_at)} · {prazoLabel(enc.prazo_pagamento)}
          {enc.envio_previsto && !enc.data_envio && <> · envio previsto <strong style={{ color: '#cbd5e1' }}>{data(enc.envio_previsto)}</strong></>}
          {enc.data_vencimento && <> · vence <strong style={{ color: '#cbd5e1' }}>{data(enc.data_vencimento)}</strong></>}
        </div>
        <div style={{ fontWeight: 800 }}>{eur(enc.total_cents)}</div>
        {enc.fatura_nome && <span title="Fatura disponível">🧾</span>}
        <span style={{ color: '#8a96aa' }}>{aberta ? '▴' : '▾'}</span>
      </div>

      {(enc.estado === 'suspensa' || enc.estado === 'cancelada') && enc.estado_motivo && (
        <p style={{ margin: '10px 0 0', fontSize: 13, color: est.cor }}>Motivo: {enc.estado_motivo}</p>
      )}

      {aberta && (
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #334155' }}>
          <p style={{ ...c.muted, marginTop: 0 }}>{est.descricao}</p>

          {/* Itens */}
          <div style={{ marginBottom: 14 }}>
            {enc.prod_loja_encomenda_itens.map(i => (
              <div key={i.id} style={{ padding: '6px 0', borderBottom: '1px solid #0f172a' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                  <span>{i.quantidade}× {i.nome}{i.cor ? ` (${i.cor})` : ''}</span>
                  <span>{eur((i.preco_cents ?? 0) * i.quantidade)}</span>
                </div>
{Array.isArray(i.personalizacao?.textos) && i.personalizacao.textos.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                    <span style={{ fontSize: 11, color: '#8a96aa', marginRight: 2 }}>{i.personalizacao.texto_label ?? 'Nome'}s:</span>
                    {i.personalizacao.textos.map((x: string, k: number) => (
                      <span key={k} style={{ fontSize: 12, padding: '1px 8px', borderRadius: 6, background: '#1e293b', color: '#e2e8f0' }}>{x}</span>
                    ))}
                  </div>
                )}
                {i.notas && <div style={{ fontSize: 12, color: '#fbbf24', whiteSpace: 'pre-wrap' }}>📝 {i.notas}</div>}
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#94a3b8', marginTop: 8 }}>
              <span>Portes {enc.portes_cents ? eur(enc.portes_cents) : 'grátis'}{enc.codigo_usado ? ` · código ${enc.codigo_usado}` : ''}</span>
              {enc.pvp_total_cents != null && <span>PVP {eur(enc.pvp_total_cents)} · lucro <strong style={{ color: '#4ade80' }}>{eur(enc.pvp_total_cents - enc.total_cents)}</strong></span>}
            </div>
            {enc.notas && <p style={{ fontSize: 13, color: '#cbd5e1', whiteSpace: 'pre-wrap', margin: '8px 0 0' }}>Notas: {enc.notas}</p>}
          </div>

          {/* Datas, fatura, rastreio */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            {enc.envio_previsto && <Pill t="Envio previsto" v={data(enc.envio_previsto)} />}
            {enc.data_envio && <Pill t="Enviada a" v={data(enc.data_envio)} />}
            {enc.prazo_pagamento && enc.prazo_pagamento !== 'pronto' && (
              <Pill t="Vencimento" v={enc.data_vencimento ? data(enc.data_vencimento) : `${enc.prazo_pagamento} dias após o envio`} />
            )}
            {enc.pago_em && <Pill t="Paga a" v={data(enc.pago_em)} />}
            {enc.fatura_nome && (
              <a href={`/api/parceiros/encomendas/fatura?id=${enc.id}`} style={{ ...c.btn, textDecoration: 'none', background: '#0e7490' }}>⬇ Fatura</a>
            )}
            {enc.codigo_rastreio && (
              enc.url_rastreio
                ? <a href={enc.url_rastreio} target="_blank" rel="noopener noreferrer" style={{ ...c.ghost, color: '#60a5fa' }}>📦 {enc.transportadora ?? 'Rastreio'} {enc.codigo_rastreio}</a>
                : <Pill t={enc.transportadora ?? 'Rastreio'} v={enc.codigo_rastreio} />
            )}
          </div>

          {/* Pagamento */}
          {enc.pago_em ? (
            <p style={{ fontSize: 13, color: '#4ade80', margin: '0 0 14px' }}>✅ Paga a {data(enc.pago_em)}{enc.metodo_pago ? ` (${METODO[enc.metodo_pago] ?? enc.metodo_pago})` : ''}.</p>
          ) : pagavel && (
            <div style={{ marginBottom: 14 }}>
              {refPendente && !aPagar && (
                <div style={{ padding: 12, background: '#0f172a', borderRadius: 10, fontSize: 14, marginBottom: 8 }}>
                  🏧 Referência Multibanco: entidade <strong>{refPendente.entidade}</strong> · ref. <strong>{refPendente.referencia?.replace(/(\d{3})(?=\d)/g, '$1 ')}</strong> · <strong>{eur(refPendente.valor_cents)}</strong>
                  <div style={{ ...c.muted, fontSize: 12 }}>A confirmação é automática quando o pagamento chegar.</div>
                </div>
              )}
              {aPagar ? (
                <PagarEncomenda encomendaId={enc.id} numero={enc.numero} totalCents={enc.total_cents} telefone={enc.morada_envio?.telefone ?? ''}
                  onPago={onAtualizar} onFechar={() => { setAPagar(false); onAtualizar(); }} />
              ) : (
                <button onClick={() => setAPagar(true)} style={c.btn}>
                  {enc.estado === 'pendente' ? `💳 Pagar agora ${eur(enc.total_cents)}` : `💶 Pagar ${eur(enc.total_cents)} (MB WAY, Multibanco ou cartão)`}
                </button>
              )}
            </div>
          )}

          {/* Conversa da proposta */}
          {(msgs.length > 0 || emProposta) && (
            <div style={{ background: '#0f172a', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#8a96aa', letterSpacing: '0.06em', marginBottom: 10 }}>PROPOSTA</div>
              {msgs.map((m, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: m.de === 'parceiro' ? 'flex-end' : 'flex-start', marginBottom: 8 }}>
                  <div style={{ maxWidth: '80%', padding: '8px 12px', borderRadius: 10, background: m.de === 'parceiro' ? '#1e3a8a' : '#334155', fontSize: 13, whiteSpace: 'pre-wrap' }}>
                    <div style={{ fontSize: 11, color: '#93c5fd', marginBottom: 3 }}>{m.de === 'parceiro' ? 'Tu' : 'pp3d'} · {new Date(m.em).toLocaleString('pt-PT')}</div>
                    {m.texto}
                    {m.de === 'pp3d' && m.total_cents != null && <div style={{ marginTop: 4, fontWeight: 700, color: '#fbbf24' }}>Total proposto: {eur(m.total_cents)}</div>}
                  </div>
                </div>
              ))}
              {enc.estado === 'proposta' && <p style={{ ...c.muted, margin: '4px 0 0' }}>A aguardar resposta da pp3d…</p>}
              {emProposta && (
                <div style={{ marginTop: 10 }}>
                  <textarea value={mensagem} onChange={e => setMensagem(e.target.value)} rows={2} maxLength={3000}
                    placeholder={enc.estado === 'proposta_respondida' ? 'Pedir nova revisão ou esclarecimento…' : 'Acrescentar uma mensagem…'} style={{ ...c.input, resize: 'vertical' }} />
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                    {enc.estado === 'proposta_respondida' && (
                      <button onClick={() => acao('aceitar')} disabled={aEnviar} style={{ ...c.btn, background: '#15803d' }}>
                        ✓ Aceitar {enc.prazo_pagamento === 'pronto' && enc.total_cents > 0 ? `e pagar ${eur(enc.total_cents)}` : `(${eur(enc.total_cents)})`}
                      </button>
                    )}
                    <button onClick={() => acao('responder')} disabled={aEnviar} style={c.btn}>Enviar mensagem</button>
                    <button onClick={() => acao('recusar')} disabled={aEnviar} style={{ ...c.ghost, color: '#f87171', borderColor: '#451a1a' }}>Recusar</button>
                  </div>
                </div>
              )}
            </div>
          )}
          {erro && <p style={{ color: '#f87171', fontSize: 13, margin: '10px 0 0' }}>{erro}</p>}
        </div>
      )}
    </div>
  );
}

function Pill({ t, v }: { t: string; v: string }) {
  return (
    <div style={{ padding: '6px 12px', background: '#0f172a', borderRadius: 8, fontSize: 12 }}>
      <span style={{ color: '#8a96aa' }}>{t}: </span><strong>{v}</strong>
    </div>
  );
}
