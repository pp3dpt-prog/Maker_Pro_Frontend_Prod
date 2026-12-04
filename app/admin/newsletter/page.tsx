'use client';
// Newsletter de makers (admin): o rascunho semanal é gerado sozinho; aqui revês, ajustas e envias.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { confirmar } from '@/lib/admin/dialogo';
import type { Secao } from '@/lib/newsletter';

type Edicao = { id: string; assunto: string; preheader: string | null; secoes: Secao[]; estado: string; semana: string | null; destinos: string[] | null; enviados: number | null; total: number | null; enviada_em: string | null; created_at: string };
type Subscritor = { id: string; email: string; nome: string | null; estado: string; origem: string | null; created_at: string };
type Dados = { edicoes: Edicao[]; subscritores: Subscritor[]; contagens: { contas: number; subscritores: number; ambas: number }; listas: Record<string, string>; limite: { diario: number; hoje: number } };

const c = {
  page: { minHeight: '100vh', background: '#080c10', color: '#f1f5f9', fontFamily: 'Inter, Arial, sans-serif', padding: '32px 24px' } as React.CSSProperties,
  card: { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 14, padding: 20, marginBottom: 16 } as React.CSSProperties,
  input: { width: '100%', background: '#080c10', border: '1px solid #1e293b', borderRadius: 8, padding: '9px 12px', color: '#f1f5f9', fontSize: 14, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' } as React.CSSProperties,
  label: { display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8a96aa', margin: '12px 0 6px' } as React.CSSProperties,
  btn: (cor: string, cheio = true): React.CSSProperties => ({ padding: '9px 14px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: cheio ? cor : 'transparent', color: cheio ? '#fff' : cor, border: cheio ? 'none' : `1px solid ${cor}66` }),
};
const data = (s: string) => new Date(s).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
const NOMES: Record<string, string> = { intro: 'Abertura', produtos: 'Secção de produtos', artigo: 'Notícia / assunto', dica: 'Dica de manutenção', fecho: 'Despedida' };

export default function NewsletterAdmin() {
  const [d, setD] = useState<Dados | null>(null);
  const [aba, setAba] = useState<'edicoes' | 'subscritores'>('edicoes');
  const [selId, setSelId] = useState<string | null>(null);
  const [edit, setEdit] = useState<Edicao | null>(null);
  const [destinos, setDestinos] = useState<string[]>(['contas', 'subscritores']);
  const [ocupado, setOcupado] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; txt: string } | null>(null);
  const [versao, setVersao] = useState(0);

  async function carregar(manterSel = true) {
    const r = await fetch('/api/admin/newsletter');
    if (!r.ok) { setMsg({ ok: false, txt: (await r.json().catch(() => ({}))).error || 'Erro ao carregar.' }); return; }
    const j: Dados = await r.json();
    setD(j);
    const id = manterSel && selId && j.edicoes.some(e => e.id === selId) ? selId : j.edicoes[0]?.id ?? null;
    setSelId(id);
    setEdit(j.edicoes.find(e => e.id === id) ?? null);
  }
  useEffect(() => { carregar(false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const post = async (body: object) => {
    const r = await fetch('/api/admin/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, j: await r.json().catch(() => ({})) };
  };

  async function acao(nome: string, fn: () => Promise<void>) {
    setOcupado(nome); setMsg(null);
    try { await fn(); } finally { setOcupado(''); }
  }

  const gerar = () => acao('gerar', async () => {
    const r = await post({ acao: 'gerar' });
    if (!r.ok) { setMsg({ ok: false, txt: r.j.error }); return; }
    setMsg({ ok: true, txt: '✓ Rascunho novo gerado.' });
    setSelId(r.j.id); await carregar(false); setSelId(r.j.id);
    setVersao(v => v + 1);
  });

  const guardar = (silencioso = false) => acao('guardar', async () => {
    if (!edit) return;
    const r = await post({ acao: 'guardar', id: edit.id, assunto: edit.assunto, preheader: edit.preheader, secoes: edit.secoes });
    if (!r.ok) { setMsg({ ok: false, txt: r.j.error }); return; }
    if (!silencioso) setMsg({ ok: true, txt: '✓ Alterações guardadas.' });
    setVersao(v => v + 1); await carregar();
  });

  const teste = () => acao('teste', async () => {
    if (!edit) return;
    await post({ acao: 'guardar', id: edit.id, assunto: edit.assunto, preheader: edit.preheader, secoes: edit.secoes });
    const r = await post({ acao: 'teste', id: edit.id });
    setMsg(r.ok ? { ok: true, txt: `✓ Teste enviado para ${r.j.para}.` } : { ok: false, txt: r.j.error });
  });

  const enviar = () => acao('enviar', async () => {
    if (!edit || !d) return;
    if (!destinos.length) { setMsg({ ok: false, txt: 'Escolhe pelo menos uma lista.' }); return; }
    const total = destinos.length === 2 ? d.contagens.ambas : destinos[0] === 'contas' ? d.contagens.contas : d.contagens.subscritores;
    const hoje = Math.max(0, d.limite.diario - d.limite.hoje);
    const dias = total > hoje ? 1 + Math.ceil((total - hoje) / d.limite.diario) : 1;
    const plano = total > hoje ? `\n\nLimite: ${d.limite.diario} por dia. Hoje seguem ${hoje}; o resto vai nos ${dias - 1} dia${dias - 1 === 1 ? '' : 's'} seguinte${dias - 1 === 1 ? '' : 's'} (às 8h).` : '';
    if (!await confirmar(`Enviar "${edit.assunto}" a ${total} pessoa${total === 1 ? '' : 's'} (${destinos.map(x => d.listas[x]).join(' + ')})?${plano}\n\nDepois de enviada não dá para desfazer.`, { ok: 'Enviar newsletter' })) return;
    await post({ acao: 'guardar', id: edit.id, assunto: edit.assunto, preheader: edit.preheader, secoes: edit.secoes });
    const r = await post({ acao: 'enviar', id: edit.id, destinos });
    setMsg(r.ok ? { ok: true, txt: r.j.enviadosHoje >= r.j.total
      ? `✓ Enviada a ${r.j.total} pessoas.`
      : `✓ Hoje seguiram ${r.j.enviadosHoje} de ${r.j.total}. O resto segue automaticamente nos próximos dias (${r.j.limite} por dia, às 8h).${r.j.erros?.length ? ` Aviso: ${r.j.erros[0]}` : ''}` } : { ok: false, txt: r.j.error });
    await carregar();
  });

  const descartar = () => acao('descartar', async () => {
    if (!edit || !await confirmar('Descartar este rascunho?', { ok: 'Descartar', perigo: true })) return;
    await post({ acao: 'descartar', id: edit.id });
    await carregar(false);
  });

  async function removerSub(s: Subscritor) {
    if (!await confirmar(`Remover ${s.email} da lista? (Para deixar de enviar, também podes deixar o estado "cancelado".)`, { ok: 'Remover', perigo: true })) return;
    await fetch(`/api/admin/newsletter?subscritor=${s.id}`, { method: 'DELETE' });
    carregar();
  }

  const setSecao = (i: number, patch: Partial<Secao> | Record<string, unknown>) =>
    setEdit(e => e && ({ ...e, secoes: e.secoes.map((s, k) => k === i ? ({ ...s, ...patch } as Secao) : s) }));

  const rascunho = edit?.estado === 'rascunho';

  return (
    <div style={c.page}>
      <div style={{ maxWidth: 1240, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
          <div>
            <Link href="/admin" style={{ color: '#8a96aa', fontSize: 13, textDecoration: 'none' }}>← Painel admin</Link>
            <h1 style={{ margin: '6px 0 4px', fontSize: 26, fontWeight: 800 }}>📰 Newsletter Makers</h1>
            <p style={{ margin: 0, color: '#8a96aa', fontSize: 14 }}>Todas as segundas às 7h é gerado um rascunho novo (novidades, modelos, filamentos, notícia da semana e dica de manutenção). Revês e carregas em Enviar.</p>
          </div>
          <button onClick={gerar} disabled={!!ocupado} style={c.btn('#93c5fd', false)}>{ocupado === 'gerar' ? 'A gerar… (até 1 min)' : '✨ Gerar rascunho agora'}</button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          {(['edicoes', 'subscritores'] as const).map(a => (
            <button key={a} onClick={() => setAba(a)} style={{ ...c.btn(aba === a ? '#2563eb' : '#334155', aba === a) }}>
              {a === 'edicoes' ? 'Edições' : `Subscritores${d ? ` (${d.contagens.subscritores} ativos)` : ''}`}
            </button>
          ))}
        </div>

        {msg && <p style={{ color: msg.ok ? '#86efac' : '#f87171', fontSize: 14, margin: '0 0 12px' }}>{msg.txt}</p>}
        {!d && <p style={{ color: '#8a96aa' }}>A carregar…</p>}

        {d && aba === 'edicoes' && (
          <div style={{ display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
            {/* Lista */}
            <div style={c.card}>
              {d.edicoes.length === 0 && <p style={{ color: '#8a96aa', fontSize: 13, margin: 0 }}>Ainda sem edições. Carrega em “Gerar rascunho agora”.</p>}
              {d.edicoes.map(e => (
                <button key={e.id} onClick={() => { setSelId(e.id); setEdit(e); setMsg(null); }}
                  style={{ display: 'block', width: '100%', textAlign: 'left', background: e.id === selId ? '#1e293b' : 'transparent', border: 'none', borderRadius: 8, padding: '10px', cursor: 'pointer', color: '#f1f5f9', marginBottom: 4 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.35 }}>{e.assunto}</div>
                  <div style={{ fontSize: 11, color: e.estado === 'enviada' ? '#86efac' : '#fbbf24', marginTop: 4 }}>
                    {e.estado === 'enviada' ? `✓ Enviada ${data(e.enviada_em!)} · ${e.enviados ?? 0}` : e.estado === 'a_enviar' ? `⏳ A enviar · ${e.enviados ?? 0} de ${e.total ?? '?'}` : `Rascunho · ${data(e.created_at)}`}
                  </div>
                </button>
              ))}
            </div>

            {/* Edição */}
            {edit ? (
              <div style={c.card}>
                <label style={{ ...c.label, marginTop: 0 }}>Assunto</label>
                <input value={edit.assunto} disabled={!rascunho} onChange={e => setEdit({ ...edit, assunto: e.target.value })} style={c.input} />
                <label style={c.label}>Pré-visualização (texto ao lado do assunto)</label>
                <input value={edit.preheader ?? ''} disabled={!rascunho} onChange={e => setEdit({ ...edit, preheader: e.target.value })} style={c.input} />
                {edit.secoes.map((s, i) => (
                  <div key={i} style={{ borderTop: '1px solid #1e293b', marginTop: 16, paddingTop: 4 }}>
                    <label style={c.label}>{NOMES[s.tipo]}{'titulo' in s ? '' : ''}</label>
                    {'titulo' in s && <input value={s.titulo} disabled={!rascunho} onChange={e => setSecao(i, { titulo: e.target.value })} style={{ ...c.input, fontWeight: 700, marginBottom: 6 }} />}
                    {'texto' in s && <textarea value={s.texto ?? ''} disabled={!rascunho} onChange={e => setSecao(i, { texto: e.target.value })} rows={s.tipo === 'artigo' || s.tipo === 'dica' ? 6 : 3} style={{ ...c.input, resize: 'vertical' }} />}
                    {s.tipo === 'produtos' && s.itens.map((it, k) => (
                      <div key={k} style={{ marginTop: 6 }}>
                        <div style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 600 }}>{it.nome}</div>
                        <textarea value={it.texto} disabled={!rascunho} rows={2} style={{ ...c.input, resize: 'vertical', fontSize: 13 }}
                          onChange={e => setSecao(i, { itens: s.itens.map((x, j) => j === k ? { ...x, texto: e.target.value } : x) })} />
                      </div>
                    ))}
                  </div>
                ))}
                {rascunho && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
                    <button onClick={() => guardar()} disabled={!!ocupado} style={c.btn('#93c5fd', false)}>{ocupado === 'guardar' ? 'A guardar…' : '💾 Guardar e atualizar pré-visualização'}</button>
                    <button onClick={descartar} disabled={!!ocupado} style={c.btn('#f87171', false)}>Descartar</button>
                  </div>
                )}
              </div>
            ) : <div />}

            {/* Pré-visualização + envio */}
            {edit ? (
              <div>
                {rascunho ? (
                  <div style={c.card}>
                    <div style={{ fontWeight: 800, marginBottom: 4 }}>Enviar para</div>
                    <div style={{ fontSize: 12, color: '#8a96aa', marginBottom: 10 }}>Limite de {d.limite.diario} emails por dia ({Math.max(0, d.limite.diario - d.limite.hoje)} disponíveis hoje). Se forem mais, o resto segue nos dias seguintes, às 8h.</div>
                    {Object.entries(d.listas).map(([k, nome]) => (
                      <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, color: '#cbd5e1', marginBottom: 6 }}>
                        <input type="checkbox" checked={destinos.includes(k)} onChange={e => setDestinos(x => e.target.checked ? [...x, k] : x.filter(y => y !== k))} />
                        {nome} <span style={{ color: '#64748b' }}>({k === 'contas' ? d.contagens.contas : d.contagens.subscritores})</span>
                      </label>
                    ))}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                      <button onClick={teste} disabled={!!ocupado} style={c.btn('#93c5fd', false)}>{ocupado === 'teste' ? 'A enviar…' : '✉️ Enviar teste para mim'}</button>
                      <button onClick={enviar} disabled={!!ocupado || !destinos.length} style={c.btn('#16a34a')}>{ocupado === 'enviar' ? 'A enviar…' : '🚀 Enviar newsletter'}</button>
                    </div>
                  </div>
                ) : (
                  edit.estado === 'a_enviar' ? (
                    <div style={{ ...c.card, color: '#fbbf24', fontSize: 14 }}>
                      ⏳ A enviar: {edit.enviados ?? 0} de {edit.total ?? '?'} já receberam ({(edit.destinos ?? []).map(x => d.listas[x] ?? x).join(' + ')}). O resto segue automaticamente, {d.limite.diario} por dia, às 8h.
                    </div>
                  ) : (
                    <div style={{ ...c.card, color: '#86efac', fontSize: 14 }}>
                      ✓ Enviada a {edit.enviados ?? 0} pessoas em {edit.enviada_em ? data(edit.enviada_em) : '—'} ({(edit.destinos ?? []).map(x => d.listas[x] ?? x).join(' + ')}).
                    </div>
                  )
                )}
                <iframe key={`${edit.id}-${versao}`} src={`/api/admin/newsletter/preview?id=${edit.id}&v=${versao}`} title="Pré-visualização"
                  style={{ width: '100%', height: 900, border: '1px solid #1e293b', borderRadius: 14, background: '#05080c' }} />
              </div>
            ) : <div />}
          </div>
        )}

        {d && aba === 'subscritores' && (
          <div style={c.card}>
            <p style={{ color: '#94a3b8', fontSize: 13, marginTop: 0 }}>
              Makers com conta: <strong style={{ color: '#f1f5f9' }}>{d.contagens.contas}</strong> · Subscritores ativos do formulário: <strong style={{ color: '#f1f5f9' }}>{d.contagens.subscritores}</strong> · Total sem repetidos: <strong style={{ color: '#f1f5f9' }}>{d.contagens.ambas}</strong>.
              O formulário está no rodapé do site e em <Link href="/newsletter" style={{ color: '#93c5fd' }}>pp3d.pt/newsletter</Link>.
            </p>
            {d.subscritores.length === 0 ? <p style={{ color: '#64748b', fontStyle: 'italic' }}>Ainda sem subscritores do formulário.</p> : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead><tr>{['Email', 'Nome', 'Estado', 'Desde', ''].map(h => <th key={h} style={{ textAlign: 'left', color: '#8a96aa', fontSize: 11, textTransform: 'uppercase', padding: '8px 6px', borderBottom: '1px solid #1e293b' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {d.subscritores.map(s => (
                    <tr key={s.id} style={{ borderBottom: '1px solid #1e293b' }}>
                      <td style={{ padding: '8px 6px' }}>{s.email}</td>
                      <td style={{ padding: '8px 6px', color: '#94a3b8' }}>{s.nome ?? '—'}</td>
                      <td style={{ padding: '8px 6px', color: s.estado === 'ativo' ? '#86efac' : s.estado === 'pendente' ? '#fbbf24' : '#f87171' }}>
                        {s.estado === 'pendente' ? 'Por confirmar' : s.estado === 'ativo' ? 'Ativo' : s.origem === 'conta' ? 'Cancelou (tem conta)' : 'Cancelou'}
                      </td>
                      <td style={{ padding: '8px 6px', color: '#94a3b8' }}>{data(s.created_at)}</td>
                      <td style={{ padding: '8px 6px', textAlign: 'right' }}>
                        <button onClick={() => removerSub(s)} title="Remover" style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}>🗑</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
