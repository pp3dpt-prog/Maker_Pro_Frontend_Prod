'use client';
// Admin — Fornecedores: ficha de cada fornecedor/marca (contactos, condições comerciais), estado da relação,
// histórico datado de contactos, data de próximo seguimento (com alerta quando passa) e ligação às
// encomendas e artigos do inventário (prod_inv_encomendas / prod_inv_artigos via fornecedor_id).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabaseClient';
import { s, eur } from '@/app/admin/loja/_ui';
import { confirmar } from '@/lib/admin/dialogo';

type Estado = 'por_contactar' | 'contactado' | 'proposta_enviada' | 'em_negociacao' | 'ativo' | 'sem_interesse' | 'pausado';
type TipoNota = 'nota' | 'email_enviado' | 'email_recebido' | 'chamada' | 'reuniao' | 'encomenda';

interface Fornecedor {
  id: string; nome: string; tipos: string[]; estado: Estado;
  contacto_nome: string | null; email: string | null; emails_extra: string | null; telefone: string | null;
  site: string | null; morada: string | null; pais: string | null; nif: string | null; conta_login: string | null;
  desconto: string | null; prazo_pagamento: string | null; portes: string | null; prazo_entrega: string | null; condicoes: string | null;
  ultimo_contacto: string | null; proximo_seguimento: string | null; notas: string | null; ativo: boolean;
}
interface Nota { id: string; fornecedor_id: string; data: string; tipo: TipoNota; texto: string; link: string | null }
interface Enc { id: string; fornecedor_id: string | null; fornecedor: string; referencia: string | null; data: string; estado: string; pago: boolean; portes_cents: number; prod_inv_encomenda_linhas: { total_cents: number }[] }
interface Art { id: string; nome: string; cor: string | null; fornecedor_id: string | null; ativo: boolean }

const ESTADOS: Record<Estado, [string, string]> = {
  por_contactar: ['Por contactar', '#94a3b8'],
  contactado: ['Contactado', '#60a5fa'],
  proposta_enviada: ['Proposta enviada', '#fbbf24'],
  em_negociacao: ['Em negociação', '#a78bfa'],
  ativo: ['Ativo', '#34d399'],
  sem_interesse: ['Sem interesse', '#f87171'],
  pausado: ['Pausado', '#64748b'],
};
const TIPOS: Record<string, string> = {
  filamentos: '🧵 Filamentos', pecas: '🔧 Peças', impressoras: '🖨️ Impressoras / assistência',
  marca: '🏷️ Marca', stl: '📐 Modelos STL', servicos: '🤝 Serviços', outro: '📦 Outro',
};
const TIPO_NOTA: Record<TipoNota, string> = {
  nota: '📝 Nota', email_enviado: '📤 Email enviado', email_recebido: '📥 Email recebido',
  chamada: '📞 Chamada', reuniao: '🤝 Reunião', encomenda: '📦 Encomenda',
};
const CONTACTO: TipoNota[] = ['email_enviado', 'email_recebido', 'chamada', 'reuniao', 'encomenda'];

const hoje = () => new Date().toISOString().slice(0, 10);
const maisDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const fmt = (d: string | null) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-PT') : '—');
const atrasado = (f: Fornecedor) => !!f.proximo_seguimento && f.proximo_seguimento <= hoje() && f.ativo;
const totalEnc = (e: Enc) => e.prod_inv_encomenda_linhas.reduce((a, l) => a + l.total_cents, 0) + (e.portes_cents || 0);

export default function AdminFornecedoresPage() {
  const [lista, setLista] = useState<Fornecedor[]>([]);
  const [notas, setNotas] = useState<Nota[]>([]);
  const [encs, setEncs] = useState<Enc[]>([]);
  const [arts, setArts] = useState<Art[]>([]);
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [estado, setEstado] = useState<'' | Estado | 'seguimento'>('');
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);

  const carregar = useCallback(async () => {
    const [f, n, e, a] = await Promise.all([
      supabase.from('prod_fornecedores').select('*').order('nome'),
      supabase.from('prod_fornecedores_notas').select('*').order('data', { ascending: false }).order('criado_em', { ascending: false }),
      supabase.from('prod_inv_encomendas').select('id, fornecedor_id, fornecedor, referencia, data, estado, pago, portes_cents, prod_inv_encomenda_linhas(total_cents)').order('data', { ascending: false }),
      supabase.from('prod_inv_artigos').select('id, nome, cor, fornecedor_id, ativo').order('nome'),
    ]);
    const err = [f, n, e, a].find(r => r.error)?.error;
    setErro(err?.message ?? '');
    setLista((f.data ?? []) as Fornecedor[]); setNotas((n.data ?? []) as Nota[]);
    setEncs((e.data ?? []) as Enc[]); setArts((a.data ?? []) as Art[]);
    setLoading(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const vis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return lista
      .filter(f => !q || [f.nome, f.email, f.emails_extra, f.contacto_nome, f.condicoes, f.notas].some(x => x?.toLowerCase().includes(q)))
      .filter(f => !tipo || f.tipos.includes(tipo))
      .filter(f => !estado || (estado === 'seguimento' ? atrasado(f) : f.estado === estado))
      .sort((a, b) => Number(atrasado(b)) - Number(atrasado(a)) || a.nome.localeCompare(b.nome));
  }, [lista, busca, tipo, estado]);

  const nAtraso = lista.filter(atrasado).length;
  const nAtivos = lista.filter(f => f.estado === 'ativo').length;
  const nEspera = lista.filter(f => ['proposta_enviada', 'contactado', 'em_negociacao'].includes(f.estado)).length;
  const gasto = encs.filter(e => e.estado === 'recebida').reduce((a, e) => a + totalEnc(e), 0);

  const kpi = (label: string, valor: string | number, cor = '#f1f5f9', onClick?: () => void) => (
    <div onClick={onClick} style={{ ...s.card, padding: 18, cursor: onClick ? 'pointer' : 'default' }}>
      <p style={{ ...s.label, margin: 0 }}>{label}</p>
      <p style={{ fontSize: 24, fontWeight: 800, margin: '8px 0 0', color: cor }}>{valor}</p>
    </div>
  );

  return (
    <div style={s.page}>
      <div style={s.wrap}>
        <Link href="/admin" style={{ ...s.btnGhost, marginBottom: 20 }}>← Admin</Link>
        <h1 style={s.h1}>🚚 Fornecedores</h1>
        <p style={s.sub}>Contactos, condições comerciais, estado das propostas e histórico de cada fornecedor e marca.</p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 14, marginBottom: 22 }}>
          {kpi('Fornecedores', lista.length)}
          {kpi('Ativos', nAtivos, '#34d399', () => setEstado('ativo'))}
          {kpi('À espera de resposta', nEspera, '#fbbf24')}
          {kpi('Seguimento em atraso', nAtraso, nAtraso ? '#f87171' : '#f1f5f9', () => setEstado('seguimento'))}
          {kpi('Compras recebidas', eur(gasto))}
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Procurar nome, email, notas…" style={{ ...s.input, width: 240 }} />
          <select value={tipo} onChange={e => setTipo(e.target.value)} style={{ ...s.input, width: 'auto' }}>
            <option value="">Todos os tipos</option>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={estado} onChange={e => setEstado(e.target.value as any)} style={{ ...s.input, width: 'auto' }}>
            <option value="">Todos os estados</option>
            <option value="seguimento">⏰ Seguimento em atraso</option>
            {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
          </select>
          <div style={{ flex: 1 }} />
          <button style={s.btn} onClick={() => setNovo(v => !v)}>{novo ? 'Fechar' : '+ Novo fornecedor'}</button>
        </div>

        {erro && <p style={{ color: '#f87171', fontSize: 13 }}>Erro: {erro}</p>}
        {novo && <FormFornecedor onDone={() => { setNovo(false); carregar(); }} />}

        {loading ? <p style={{ color: '#8a96aa' }}>A carregar…</p> : vis.length === 0 ? (
          <div style={{ ...s.card, color: '#8a96aa', fontSize: 14 }}>Nenhum fornecedor com estes filtros.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {vis.map(f => {
              const [lbl, cor] = ESTADOS[f.estado];
              const late = atrasado(f);
              const minhas = encs.filter(e => e.fornecedor_id === f.id);
              return (
                <div key={f.id} style={{ ...s.card, padding: 16, borderColor: late ? 'rgba(248,113,113,0.45)' : '#1e293b', opacity: f.ativo ? 1 : 0.55 }}>
                  <div onClick={() => setAberto(aberto === f.id ? null : f.id)}
                    style={{ display: 'grid', gridTemplateColumns: 'minmax(180px,1.4fr) 150px minmax(150px,1fr) 130px 20px', gap: 12, alignItems: 'center', cursor: 'pointer' }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{f.nome}</div>
                      <div style={{ fontSize: 12, color: '#8a96aa' }}>{f.tipos.map(t => TIPOS[t] ?? t).join(' · ') || '—'}</div>
                    </div>
                    <span style={s.badge(`${cor}22`, cor)}>{lbl}</span>
                    <div style={{ fontSize: 12, color: '#cbd5e1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {f.email ?? f.telefone ?? '—'}
                      {minhas.length > 0 && <div style={{ color: '#8a96aa' }}>{minhas.length} encomenda(s)</div>}
                    </div>
                    <div style={{ fontSize: 12, color: late ? '#f87171' : '#8a96aa' }}>
                      {f.proximo_seguimento ? <>{late ? '⏰ ' : ''}Seguir {fmt(f.proximo_seguimento)}</> : f.ultimo_contacto ? `Último ${fmt(f.ultimo_contacto)}` : ''}
                    </div>
                    <span style={{ color: '#8a96aa' }}>{aberto === f.id ? '▴' : '▾'}</span>
                  </div>
                  {aberto === f.id && (
                    <Detalhe f={f} notas={notas.filter(n => n.fornecedor_id === f.id)} encs={minhas}
                      arts={arts.filter(a => a.fornecedor_id === f.id)} onChange={carregar} />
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

// ─── Detalhe ────────────────────────────────────────────────────────────────
function Detalhe({ f, notas, encs, arts, onChange }: { f: Fornecedor; notas: Nota[]; encs: Enc[]; arts: Art[]; onChange: () => void }) {
  const [editar, setEditar] = useState(false);
  const [nota, setNota] = useState({ tipo: 'nota' as TipoNota, data: hoje(), texto: '', link: '' });
  const [seg, setSeg] = useState(f.proximo_seguimento ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function patch(p: Partial<Fornecedor>, ok = '✓ Guardado') {
    setBusy(true); setMsg('');
    const { error } = await supabase.from('prod_fornecedores').update(p).eq('id', f.id);
    setBusy(false);
    if (error) setMsg('Erro: ' + error.message); else { setMsg(ok); onChange(); }
  }

  async function addNota() {
    if (!nota.texto.trim()) { setMsg('Escreve o texto da nota.'); return; }
    setBusy(true); setMsg('');
    const { error } = await supabase.from('prod_fornecedores_notas').insert({
      fornecedor_id: f.id, tipo: nota.tipo, data: nota.data, texto: nota.texto.trim(), link: nota.link.trim() || null,
    });
    if (!error && CONTACTO.includes(nota.tipo) && (!f.ultimo_contacto || nota.data > f.ultimo_contacto)) {
      await supabase.from('prod_fornecedores').update({ ultimo_contacto: nota.data }).eq('id', f.id);
    }
    setBusy(false);
    if (error) setMsg('Erro: ' + error.message);
    else { setNota({ tipo: 'nota', data: hoje(), texto: '', link: '' }); setMsg('✓ Nota acrescentada'); onChange(); }
  }

  if (editar) return <div style={{ marginTop: 14 }}><FormFornecedor existente={f} onDone={() => { setEditar(false); onChange(); }} /></div>;

  const linha = (k: string, v: React.ReactNode) => v ? (
    <div style={{ display: 'flex', gap: 10, fontSize: 13, padding: '3px 0' }}>
      <span style={{ color: '#8a96aa', minWidth: 130 }}>{k}</span><span style={{ color: '#e2e8f0', wordBreak: 'break-word' }}>{v}</span>
    </div>
  ) : null;
  const link = (u: string | null) => u ? <a href={u.startsWith('http') ? u : `https://${u}`} target="_blank" rel="noreferrer" style={{ color: '#93c5fd' }}>{u}</a> : null;
  const mail = (e: string | null) => e ? <a href={`mailto:${e}`} style={{ color: '#93c5fd' }}>{e}</a> : null;

  return (
    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #1e293b' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
        <div>
          <p style={s.label}>Contactos</p>
          {linha('Pessoa', f.contacto_nome)}
          {linha('Email', mail(f.email))}
          {linha('Outros emails', f.emails_extra)}
          {linha('Telefone', f.telefone)}
          {linha('Site', link(f.site))}
          {linha('Morada', f.morada)}
          {linha('País', f.pais)}
          {linha('NIF', f.nif)}
          {linha('Conta / login', f.conta_login)}
        </div>
        <div>
          <p style={s.label}>Condições</p>
          {linha('Desconto', f.desconto)}
          {linha('Pagamento', f.prazo_pagamento)}
          {linha('Portes', f.portes)}
          {linha('Prazo de entrega', f.prazo_entrega)}
          {f.condicoes && <p style={{ fontSize: 13, color: '#cbd5e1', margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{f.condicoes}</p>}
          {f.notas && <p style={{ fontSize: 13, color: '#fbbf24', margin: '10px 0 0', whiteSpace: 'pre-wrap' }}>👉 {f.notas}</p>}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 16 }}>
        <div>
          <label style={s.label}>Estado</label>
          <select value={f.estado} disabled={busy} onChange={e => patch({ estado: e.target.value as Estado })} style={{ ...s.input, width: 170 }}>
            {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
          </select>
        </div>
        <div>
          <label style={s.label}>Próximo seguimento</label>
          <input type="date" value={seg} onChange={e => setSeg(e.target.value)} onBlur={() => seg !== (f.proximo_seguimento ?? '') && patch({ proximo_seguimento: seg || null })} style={{ ...s.input, width: 160 }} />
        </div>
        <button style={s.btnGhost} disabled={busy} onClick={() => { const d = maisDias(7); setSeg(d); patch({ proximo_seguimento: d }, '✓ Seguimento daqui a 7 dias'); }}>+7 dias</button>
        <button style={s.btnGhost} disabled={busy} onClick={() => { setSeg(''); patch({ proximo_seguimento: null }, '✓ Sem seguimento'); }}>Sem seguimento</button>
        <div style={{ flex: 1 }} />
        {f.email && <a href={`mailto:${f.email}`} style={s.btnGhost}>✉️ Escrever</a>}
        <button style={s.btnGhost} onClick={() => setEditar(true)}>Editar ficha</button>
        <button style={s.btnGhost} disabled={busy} onClick={() => patch({ ativo: !f.ativo }, f.ativo ? '✓ Arquivado' : '✓ Reativado')}>{f.ativo ? 'Arquivar' : 'Reativar'}</button>
        <button style={s.btnDanger} disabled={busy} onClick={async () => {
          if (!(await confirmar(`Apagar ${f.nome} e o seu histórico? As encomendas e artigos do inventário ficam, só perdem a ligação.`, { perigo: true }))) return;
          const { error } = await supabase.from('prod_fornecedores').delete().eq('id', f.id);
          if (error) setMsg('Erro: ' + error.message); else onChange();
        }}>🗑 Apagar</button>
      </div>
      {msg && <p style={{ margin: '10px 0 0', fontSize: 13, color: msg.startsWith('✓') ? '#34d399' : '#f87171' }}>{msg}</p>}

      {/* Histórico */}
      <p style={{ ...s.label, marginTop: 22 }}>Histórico</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', padding: 10, background: '#0a1120', borderRadius: 10, marginBottom: 10 }}>
        <select value={nota.tipo} onChange={e => setNota({ ...nota, tipo: e.target.value as TipoNota })} style={{ ...s.input, width: 170 }}>
          {Object.entries(TIPO_NOTA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="date" value={nota.data} onChange={e => setNota({ ...nota, data: e.target.value })} style={{ ...s.input, width: 150 }} />
        <input value={nota.texto} onChange={e => setNota({ ...nota, texto: e.target.value })} onKeyDown={e => e.key === 'Enter' && addNota()} placeholder="O que aconteceu…" style={{ ...s.input, flex: 1, minWidth: 220 }} />
        <input value={nota.link} onChange={e => setNota({ ...nota, link: e.target.value })} placeholder="Link (opcional)" style={{ ...s.input, width: 180 }} />
        <button style={s.btn} disabled={busy} onClick={addNota}>Acrescentar</button>
      </div>
      {notas.length === 0 ? <p style={{ fontSize: 13, color: '#8a96aa' }}>Sem histórico.</p> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {notas.map(n => (
            <div key={n.id} style={{ display: 'flex', gap: 12, fontSize: 13, padding: '6px 10px', borderLeft: '2px solid #1e293b', alignItems: 'baseline' }}>
              <span style={{ color: '#8a96aa', minWidth: 80 }}>{fmt(n.data)}</span>
              <span style={{ minWidth: 150, color: '#cbd5e1' }}>{TIPO_NOTA[n.tipo]}</span>
              <span style={{ flex: 1, color: '#e2e8f0' }}>{n.texto}{n.link && <> · {link(n.link)}</>}</span>
              <button style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }} title="Apagar nota"
                onClick={async () => { if (await confirmar('Apagar esta nota?')) { await supabase.from('prod_fornecedores_notas').delete().eq('id', n.id); onChange(); } }}>✕</button>
            </div>
          ))}
        </div>
      )}

      {/* Inventário */}
      {(encs.length > 0 || arts.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20, marginTop: 20 }}>
          {encs.length > 0 && (
            <div>
              <p style={s.label}>Encomendas ({eur(encs.filter(e => e.estado !== 'cancelada').reduce((a, e) => a + totalEnc(e), 0))})</p>
              {encs.map(e => (
                <div key={e.id} style={{ display: 'flex', gap: 10, fontSize: 13, padding: '3px 0' }}>
                  <span style={{ color: '#8a96aa', minWidth: 80 }}>{fmt(e.data)}</span>
                  <span style={{ flex: 1 }}>{e.referencia ?? 'Encomenda'} · {e.estado}{!e.pago && e.estado !== 'cancelada' ? ' · por pagar' : ''}</span>
                  <strong>{eur(totalEnc(e))}</strong>
                </div>
              ))}
            </div>
          )}
          {arts.length > 0 && (
            <div>
              <p style={s.label}>Artigos do inventário</p>
              <p style={{ fontSize: 13, color: '#cbd5e1', margin: 0 }}>{arts.map(a => `${a.nome}${a.cor ? ` ${a.cor}` : ''}`).join(' · ')}</p>
            </div>
          )}
          <p style={{ fontSize: 12, color: '#64748b', margin: 0, gridColumn: '1/-1' }}>As compras registam-se em Geral → Carteira → Compras; escolhe lá este fornecedor.</p>
        </div>
      )}
    </div>
  );
}

// ─── Criar / editar ─────────────────────────────────────────────────────────
function FormFornecedor({ existente, onDone }: { existente?: Fornecedor; onDone: () => void }) {
  const campos = ['nome', 'contacto_nome', 'email', 'emails_extra', 'telefone', 'site', 'morada', 'pais', 'nif', 'conta_login',
    'desconto', 'prazo_pagamento', 'portes', 'prazo_entrega', 'condicoes', 'notas'] as const;
  type K = typeof campos[number];
  const [f, setF] = useState<Record<K, string>>(() => Object.fromEntries(campos.map(k => [k, (existente?.[k] as string | null) ?? ''])) as Record<K, string>);
  const [tipos, setTipos] = useState<string[]>(existente?.tipos ?? []);
  const [estado, setEstado] = useState<Estado>(existente?.estado ?? 'por_contactar');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function guardar() {
    if (!f.nome.trim()) { setMsg('Indica o nome.'); return; }
    setBusy(true); setMsg('');
    const dados: Record<string, unknown> = { tipos, estado };
    campos.forEach(k => { dados[k] = f[k].trim() || null; });
    const r = existente
      ? await supabase.from('prod_fornecedores').update(dados).eq('id', existente.id)
      : await supabase.from('prod_fornecedores').insert(dados);
    setBusy(false);
    if (r.error) setMsg(r.error.code === '23505' ? 'Já existe um fornecedor com esse nome.' : 'Erro: ' + r.error.message);
    else onDone();
  }

  const inp = (k: K, label: string, w: number | string = 200, ph = '') => (
    <div style={{ width: w }}><label style={s.label}>{label}</label>
      <input value={f[k]} placeholder={ph} onChange={e => setF({ ...f, [k]: e.target.value })} style={s.input} /></div>
  );
  const area = (k: K, label: string) => (
    <div style={{ flex: '1 1 100%' }}><label style={s.label}>{label}</label>
      <textarea value={f[k]} rows={3} onChange={e => setF({ ...f, [k]: e.target.value })} style={{ ...s.input, resize: 'vertical' }} /></div>
  );

  return (
    <div style={{ ...s.card, padding: 18, marginBottom: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        {inp('nome', 'Nome', 220)}
        <div style={{ width: 170 }}><label style={s.label}>Estado</label>
          <select value={estado} onChange={e => setEstado(e.target.value as Estado)} style={s.input}>
            {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
          </select></div>
        <div style={{ flex: '1 1 100%' }}>
          <label style={s.label}>Tipo</label>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {Object.entries(TIPOS).map(([k, v]) => (
              <label key={k} style={{ fontSize: 13, color: '#cbd5e1', display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={tipos.includes(k)} onChange={e => setTipos(t => e.target.checked ? [...t, k] : t.filter(x => x !== k))} /> {v}
              </label>
            ))}
          </div>
        </div>
        {inp('contacto_nome', 'Pessoa de contacto')}
        {inp('email', 'Email principal', 230)}
        {inp('emails_extra', 'Outros emails', 260)}
        {inp('telefone', 'Telefone', 170)}
        {inp('site', 'Site', 230)}
        {inp('morada', 'Morada', 320)}
        {inp('pais', 'País', 130)}
        {inp('nif', 'NIF', 130)}
        {inp('conta_login', 'Conta / login no site', 220, 'ex.: pp3d.pt@gmail.com')}
        {inp('desconto', 'Desconto', 260, 'ex.: 15% em peças')}
        {inp('prazo_pagamento', 'Prazo de pagamento', 180)}
        {inp('portes', 'Portes', 200)}
        {inp('prazo_entrega', 'Prazo de entrega', 160)}
        {area('condicoes', 'Condições / acordo')}
        {area('notas', 'Próximo passo / notas')}
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 14, alignItems: 'center' }}>
        <button style={s.btn} disabled={busy} onClick={guardar}>{busy ? '…' : existente ? 'Guardar' : 'Criar fornecedor'}</button>
        <button style={s.btnGhost} onClick={onDone}>Cancelar</button>
        {msg && <span style={{ fontSize: 13, color: '#f87171' }}>{msg}</span>}
      </div>
    </div>
  );
}
