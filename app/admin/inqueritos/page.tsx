'use client';
// Admin — inquéritos de feedback (separadores PP3D / PPtronica): estatísticas dos motivos e do preço, envio de
// inquéritos avulsos (quem fez perguntas por telefone/WhatsApp/email e desapareceu) e respostas.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { s } from '@/app/admin/loja/_ui';
import { MOTIVOS, NOME_MARCA, SITUACAO_LABEL, PROCURAVA, RESOLVEU, labelComoConheceu, labelDe, type Marca, type Situacao } from '@/lib/inqueritos-config';

interface Inq {
  id: string; token: string; marca: Marca; situacao: Situacao; pedido_id: string | null;
  nome: string | null; email: string | null; telefone: string | null; assunto: string | null;
  canal_envio: 'email' | 'whatsapp' | 'link' | null; enviado_em: string | null; respondido_em: string | null;
  motivos: string[]; comentario: string | null; o_que_faria_avancar: string | null; avaliacao: number | null;
  aceita_contacto: boolean; created_at: string; como_conheceu: string | null; como_conheceu_outro: string | null;
  preco_justo: number | null; encontrou_mais_barato: boolean | null; preco_concorrencia: number | null; onde_concorrencia: string | null;
  pedido: { preco_estimado: number | null } | null;
  procurava: string | null; resolveu: string | null; link: string; whatsapp: string;
}

const labelMotivo = (marca: Marca, id: string) => MOTIVOS[marca].find(m => m.id === id)?.label ?? id;
const corMarca = (m: Marca) => (m === 'pptronica' ? '#67e8f9' : '#93c5fd');

export default function AdminInqueritosPage() {
  const [itens, setItens] = useState<Inq[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState<Marca>('pp3d'); // cada marca tem o seu inquérito
  const [so, setSo] = useState<'todos' | 'respondidos' | 'pendentes'>('todos');

  // Novo inquérito avulso
  const [nv, setNv] = useState({ marca: 'pp3d' as Marca, situacao: 'questao' as Situacao, nome: '', telefone: '', email: '', assunto: '' });
  const [msg, setMsg] = useState('');
  const [aEnviar, setAEnviar] = useState(false);

  const carregar = useCallback(async () => {
    setLoading(true);
    const r = await fetch('/api/admin/inqueritos');
    const j = await r.json().catch(() => ({}));
    setItens(j.itens ?? []);
    setLoading(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const daMarca = useMemo(() => itens.filter(i => i.marca === filtro), [itens, filtro]);
  useEffect(() => { setNv(v => ({ ...v, marca: filtro })); }, [filtro]);
  const respondidos = daMarca.filter(i => i.respondido_em);
  const enviados = daMarca.filter(i => i.enviado_em || i.respondido_em);
  const taxa = enviados.length ? Math.round((respondidos.length / enviados.length) * 100) : 0;
  const notas = respondidos.filter(i => i.avaliacao).map(i => i.avaliacao!);
  const media = notas.length ? (notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1) : '—';
  const contagem = useMemo(() => {
    const c = new Map<string, { label: string; n: number }>();
    for (const i of respondidos) for (const m of i.motivos) {
      const label = labelMotivo(i.marca, m);
      c.set(label, { label, n: (c.get(label)?.n ?? 0) + 1 });
    }
    return [...c.values()].sort((a, b) => b.n - a.n);
  }, [respondidos]);
  const maxN = contagem[0]?.n ?? 1;
  const origens = useMemo(() => {
    const c = new Map<string, number>();
    for (const i of respondidos) if (i.como_conheceu) {
      const l = i.como_conheceu === 'outro' ? 'Outro' : labelComoConheceu(i.como_conheceu)!;
      c.set(l, (c.get(l) ?? 0) + 1);
    }
    return [...c.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  }, [respondidos]);
  const maxO = origens[0]?.n ?? 1;
  const contar = (campo: 'procurava' | 'resolveu', lista: { id: string; label: string }[]) => {
    const c = new Map<string, number>();
    for (const i of respondidos) if (i[campo]) { const l = labelDe(lista, i[campo])!; c.set(l, (c.get(l) ?? 0) + 1); }
    return [...c.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  };
  const procuravam = useMemo(() => contar('procurava', PROCURAVA), [respondidos]);
  const resolveram = useMemo(() => contar('resolveu', RESOLVEU), [respondidos]);
  const barras = (titulo: string, dados: { label: string; n: number }[], cor: string) => {
    const max = dados[0]?.n ?? 1;
    return (
      <div style={{ ...s.card, marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>{titulo}</h3>
        {dados.length === 0 ? <p style={{ color: '#8a96aa', margin: 0, fontSize: 14 }}>Ainda sem respostas.</p> : dados.map(c => (
          <div key={c.label} style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}><span>{c.label}</span><strong>{c.n}</strong></div>
            <div style={{ height: 8, background: '#1e293b', borderRadius: 4 }}><div style={{ width: `${(c.n / max) * 100}%`, height: '100%', background: cor, borderRadius: 4 }} /></div>
          </div>
        ))}
      </div>
    );
  };
  const precos = useMemo(() => {
    const comJusto = respondidos.filter(i => i.preco_justo != null);
    const comAmbos = comJusto.filter(i => i.pedido?.preco_estimado);
    const difs = comAmbos.map(i => (Number(i.preco_justo) - Number(i.pedido!.preco_estimado)) / Number(i.pedido!.preco_estimado) * 100);
    const resp = respondidos.filter(i => i.encontrou_mais_barato != null);
    const baratos = resp.filter(i => i.encontrou_mais_barato);
    const comConc = baratos.filter(i => i.preco_concorrencia != null && i.pedido?.preco_estimado);
    const difsConc = comConc.map(i => (Number(i.preco_concorrencia) - Number(i.pedido!.preco_estimado)) / Number(i.pedido!.preco_estimado) * 100);
    const media = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
    return {
      nJusto: comJusto.length, difJusto: media(difs), nAmbos: comAmbos.length,
      nResp: resp.length, nBaratos: baratos.length, difConc: media(difsConc), nConc: comConc.length,
      onde: baratos.map(i => i.onde_concorrencia).filter(Boolean) as string[],
    };
  }, [respondidos]);
  const pct = (n: number | null) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n}%`);
  const eur = (n: number | null | undefined) => (n == null ? '—' : `${Number(n).toFixed(2).replace('.', ',')} €`);

  const lista = daMarca.filter(i => so === 'todos' || (so === 'respondidos' ? !!i.respondido_em : !i.respondido_em));

  async function criar(canal: 'email' | 'whatsapp' | 'link') {
    setMsg('');
    if (canal === 'email' && !nv.email.trim()) return setMsg('❌ Para enviar por email, preenche o email.');
    if (!nv.nome.trim() && !nv.telefone.trim() && !nv.email.trim()) return setMsg('❌ Preenche pelo menos o nome ou um contacto.');
    setAEnviar(true);
    const janela = canal === 'whatsapp' ? window.open('about:blank', '_blank') : null;
    const r = await fetch('/api/admin/inqueritos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...nv, canal }) });
    const j = await r.json().catch(() => ({}));
    setAEnviar(false);
    if (!r.ok) { janela?.close(); return setMsg('❌ ' + (j.error ?? 'Erro.')); }
    if (canal === 'email') setMsg(j.erroEnvio ? `❌ Criado, mas o email falhou: ${j.erroEnvio}` : '✅ Enviado por email.');
    if (canal === 'whatsapp') { if (janela) janela.location.href = j.whatsapp; else window.location.href = j.whatsapp; setMsg('✅ WhatsApp aberto com a mensagem pronta — é só carregar em enviar.'); }
    if (canal === 'link') { await navigator.clipboard.writeText(j.link).catch(() => {}); setMsg('📋 Link copiado: ' + j.link); }
    setNv(v => ({ ...v, nome: '', telefone: '', email: '', assunto: '' }));
    carregar();
  }

  async function apagar(id: string) {
    if (!confirm('Apagar este inquérito?')) return;
    await fetch(`/api/admin/inqueritos?id=${id}`, { method: 'DELETE' });
    carregar();
  }

  const stat = (titulo: string, valor: string | number, sub?: string) => (
    <div style={{ ...s.card, padding: 18 }}>
      <div style={{ fontSize: 11, color: '#8a96aa', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }}>{titulo}</div>
      <div style={{ fontSize: 26, fontWeight: 800, marginTop: 6 }}>{valor}</div>
      {sub && <div style={{ fontSize: 12, color: '#8a96aa' }}>{sub}</div>}
    </div>
  );
  const chip = (on: boolean): React.CSSProperties => ({ ...s.btnGhost, padding: '6px 12px', ...(on ? { color: '#f1f5f9', borderColor: '#3b82f6' } : {}) });

  return (
    <div style={s.page}>
      <div style={s.wrap}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div>
            <h1 style={s.h1}>📝 Inquéritos de feedback</h1>
            <p style={{ ...s.sub, margin: 0 }}>Porque é que não avançaram connosco — motivos, preço e como nos conheceram. Cada marca tem o seu inquérito.</p>
          </div>
          <Link href="/admin" style={s.btnGhost}>← Admin</Link>
        </div>

        <div style={{ display: 'flex', gap: 8, margin: '20px 0' }}>
          {(['pp3d', 'pptronica'] as const).map(m => (
            <button key={m} type="button" style={chip(filtro === m)} onClick={() => setFiltro(m)}>
              {m === 'pp3d' ? '🖨️ PP3D' : '🔧 PPtronica'} <span style={{ opacity: 0.6 }}>({itens.filter(i => i.marca === m).length})</span>
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
          {stat('Enviados', enviados.length)}
          {stat('Respondidos', respondidos.length, `${taxa}% de resposta`)}
          {stat('Atendimento', media === '—' ? '—' : `${media} ★`, `${notas.length} avaliações`)}
          {stat('Aceitam nova proposta', respondidos.filter(i => i.aceita_contacto).length)}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 20, alignItems: 'start' }}>
          <div>
            {filtro === 'pp3d' ? (<>
            <div style={{ ...s.card, marginBottom: 20 }}>
              <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>💶 Preço</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 12, color: '#8a96aa' }}>Preço justo vs. o nosso orçamento</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: precos.difJusto != null && precos.difJusto < 0 ? '#fbbf24' : '#f1f5f9' }}>{pct(precos.difJusto)}</div>
                  <div style={{ fontSize: 12, color: '#8a96aa' }}>média de {precos.nAmbos} resposta(s)</div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: '#8a96aa' }}>Encontraram mais barato</div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{precos.nBaratos}/{precos.nResp}</div>
                  <div style={{ fontSize: 12, color: '#8a96aa' }}>{precos.nResp ? Math.round(precos.nBaratos / precos.nResp * 100) : 0}% de quem respondeu</div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: '#8a96aa' }}>Concorrência vs. o nosso orçamento</div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{pct(precos.difConc)}</div>
                  <div style={{ fontSize: 12, color: '#8a96aa' }}>média de {precos.nConc} resposta(s)</div>
                </div>
              </div>
              {precos.onde.length > 0 && <p style={{ margin: '14px 0 0', fontSize: 13, color: '#cbd5e1' }}><span style={{ color: '#8a96aa' }}>Onde encontraram mais barato:</span> {precos.onde.join(' · ')}</p>}
              <p style={{ margin: '12px 0 0', fontSize: 12, color: '#64748b' }}>Valores negativos = os clientes esperavam pagar menos do que o orçamento.</p>
            </div>

            </>) : (<>
              {barras('🔎 O que procuravam', procuravam, '#06b6d4')}
              {barras('✅ Conseguiram resolver?', resolveram, '#a78bfa')}
            </>)}

            <div style={{ ...s.card, marginBottom: 20 }}>
              <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>{filtro === 'pptronica' ? 'Porque não continuaram' : 'Motivos mais escolhidos'}</h3>
              {contagem.length === 0 ? <p style={{ color: '#8a96aa', margin: 0, fontSize: 14 }}>Ainda sem respostas.</p> : contagem.map(c => (
                <div key={c.label} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                    <span>{c.label}</span><strong>{c.n}</strong>
                  </div>
                  <div style={{ height: 8, background: '#1e293b', borderRadius: 4 }}>
                    <div style={{ width: `${(c.n / maxN) * 100}%`, height: '100%', background: '#3b82f6', borderRadius: 4 }} />
                  </div>
                </div>
              ))}
            </div>

            <div style={{ ...s.card, marginBottom: 20 }}>
              <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>Como nos conheceram</h3>
              {origens.length === 0 ? <p style={{ color: '#8a96aa', margin: 0, fontSize: 14 }}>Ainda sem respostas.</p> : origens.map(c => (
                <div key={c.label} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                    <span>{c.label}</span><strong>{c.n}</strong>
                  </div>
                  <div style={{ height: 8, background: '#1e293b', borderRadius: 4 }}>
                    <div style={{ width: `${(c.n / maxO) * 100}%`, height: '100%', background: '#10b981', borderRadius: 4 }} />
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              {(['todos', 'respondidos', 'pendentes'] as const).map(x => (
                <button key={x} type="button" style={chip(so === x)} onClick={() => setSo(x)}>{x === 'todos' ? 'Todos' : x === 'respondidos' ? 'Respondidos' : 'Sem resposta'}</button>
              ))}
            </div>

            {loading ? <p style={{ color: '#8a96aa' }}>A carregar…</p> : lista.length === 0 ? <p style={{ color: '#8a96aa' }}>Nada para mostrar.</p> : (
              <div style={{ display: 'grid', gap: 12 }}>
                {lista.map(i => (
                  <div key={i.id} style={s.card}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <strong>{i.nome || i.email || i.telefone || 'Cliente'}</strong>
                        <span style={s.badge('rgba(59,130,246,0.15)', corMarca(i.marca))}>{NOME_MARCA[i.marca]}</span>
                        <span style={{ fontSize: 12, color: '#8a96aa' }}>{SITUACAO_LABEL[i.situacao]}</span>
                      </div>
                      <span style={{ fontSize: 12, color: i.respondido_em ? '#86efac' : '#fbbf24' }}>
                        {i.respondido_em ? `Respondido ${new Date(i.respondido_em).toLocaleDateString('pt-PT')}` : `Sem resposta · ${i.canal_envio ?? 'por enviar'}${i.enviado_em ? ' ' + new Date(i.enviado_em).toLocaleDateString('pt-PT') : ''}`}
                      </span>
                    </div>
                    {i.assunto && <p style={{ margin: '0 0 8px', fontSize: 13, color: '#8a96aa' }}>Sobre: {i.assunto}{i.pedido_id && <> · <Link href={`/admin/pedidos/${i.pedido_id}`} style={{ color: '#93c5fd' }}>ver pedido</Link></>}</p>}
                    {i.respondido_em && (
                      <div style={{ fontSize: 14, color: '#cbd5e1', lineHeight: 1.6 }}>
                        {i.procurava && <p style={{ margin: '0 0 6px' }}><span style={{ color: '#8a96aa' }}>Procurava:</span> {labelDe(PROCURAVA, i.procurava)}</p>}
                        {i.resolveu && <p style={{ margin: '0 0 6px' }}><span style={{ color: '#8a96aa' }}>Conseguiu resolver:</span> {labelDe(RESOLVEU, i.resolveu)}</p>}
                        {i.motivos.length > 0 && <p style={{ margin: '0 0 6px' }}>🔹 {i.motivos.map(m => labelMotivo(i.marca, m)).join(' · ')}</p>}
                        {i.avaliacao && <p style={{ margin: '0 0 6px', color: '#f59e0b' }}>{'★'.repeat(i.avaliacao)}{'☆'.repeat(5 - i.avaliacao)}</p>}
                        {(i.preco_justo != null || i.encontrou_mais_barato != null) && (
                          <p style={{ margin: '0 0 6px' }}>
                            💶 Orçamento {eur(i.pedido?.preco_estimado)}
                            {i.preco_justo != null && <> · achava justo <strong>{eur(i.preco_justo)}</strong></>}
                            {i.encontrou_mais_barato === false && <> · não encontrou mais barato</>}
                            {i.encontrou_mais_barato && <> · encontrou mais barato{i.preco_concorrencia != null && <> por <strong>{eur(i.preco_concorrencia)}</strong></>}{i.onde_concorrencia && <> em {i.onde_concorrencia}</>}</>}
                          </p>
                        )}
                        {i.o_que_faria_avancar && <p style={{ margin: '0 0 6px' }}><span style={{ color: '#8a96aa' }}>O que o faria avançar:</span> {i.o_que_faria_avancar}</p>}
                        {i.como_conheceu && <p style={{ margin: '0 0 6px' }}><span style={{ color: '#8a96aa' }}>Como nos conheceu:</span> {labelComoConheceu(i.como_conheceu, i.como_conheceu_outro)}</p>}
                        {i.comentario && <p style={{ margin: '0 0 6px' }}><span style={{ color: '#8a96aa' }}>Comentário:</span> {i.comentario}</p>}
                        {i.aceita_contacto && <p style={{ margin: 0, color: '#86efac' }}>✅ {i.marca === 'pptronica' ? 'Quer que voltemos a falar' : 'Aceita ser contactado com nova proposta'} {[i.email, i.telefone].filter(Boolean).join(' · ')}</p>}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                      {!i.respondido_em && <a href={i.whatsapp} target="_blank" rel="noreferrer" style={{ ...s.btnGhost, padding: '6px 12px' }}>💬 Reenviar por WhatsApp</a>}
                      {!i.respondido_em && <button type="button" style={{ ...s.btnGhost, padding: '6px 12px' }} onClick={() => navigator.clipboard.writeText(i.link)}>🔗 Copiar link</button>}
                      <button type="button" style={s.btnDanger} onClick={() => apagar(i.id)}>Apagar</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ ...s.card, position: 'sticky', top: 24 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Novo inquérito {NOME_MARCA[filtro]}</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: '#8a96aa', lineHeight: 1.5 }}>
              Para quem falou contigo por telefone, WhatsApp ou email e não voltou. (Para pedidos do site, usa o botão na página do pedido.)
            </p>
            <label style={s.label}>Situação</label>
            <select style={{ ...s.input, marginBottom: 12 }} value={nv.situacao} onChange={e => setNv(v => ({ ...v, situacao: e.target.value as Situacao }))}>
              <option value="questao">Fez perguntas e não voltou</option>
              <option value="sem_resposta">Enviei orçamento e não respondeu</option>
              <option value="recusou">Recusou o orçamento</option>
            </select>
            <label style={s.label}>Nome</label>
            <input style={{ ...s.input, marginBottom: 12 }} value={nv.nome} onChange={e => setNv(v => ({ ...v, nome: e.target.value }))} />
            <label style={s.label}>Telemóvel (WhatsApp)</label>
            <input style={{ ...s.input, marginBottom: 12 }} value={nv.telefone} onChange={e => setNv(v => ({ ...v, telefone: e.target.value }))} placeholder="9xx xxx xxx" />
            <label style={s.label}>Email</label>
            <input style={{ ...s.input, marginBottom: 12 }} value={nv.email} onChange={e => setNv(v => ({ ...v, email: e.target.value }))} />
            <label style={s.label}>Sobre o quê</label>
            <input style={{ ...s.input, marginBottom: 16 }} value={nv.assunto} onChange={e => setNv(v => ({ ...v, assunto: e.target.value }))} placeholder="Ex.: reparação de portátil HP" />
            <div style={{ display: 'grid', gap: 8 }}>
              <button type="button" style={{ ...s.btn, background: '#15803d' }} disabled={aEnviar} onClick={() => criar('whatsapp')}>💬 Enviar por WhatsApp</button>
              <button type="button" style={s.btn} disabled={aEnviar} onClick={() => criar('email')}>✉️ Enviar por email</button>
              <button type="button" style={s.btnGhost} disabled={aEnviar} onClick={() => criar('link')}>🔗 Só copiar o link</button>
            </div>
            {msg && <p style={{ margin: '12px 0 0', fontSize: 13, color: '#cbd5e1', wordBreak: 'break-all' }}>{msg}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
