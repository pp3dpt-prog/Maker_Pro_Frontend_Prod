'use client';
// Admin: Parceiros/Revendedores — condições de cada parceiro, códigos/campanhas exclusivas,
// portes das encomendas de parceiros e ficheiros partilhados (catálogos, fotos…).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { s, eur } from '../loja/_ui';
import ParceiroFicheiros from '@/components/ParceiroFicheiros';
import EncomendasParceiros from '@/components/admin/revendedores/EncomendasParceiros';
import { PRAZOS, prazoLabel } from '@/lib/revendedores';

type Morada = { nome?: string; morada?: string; codigo_postal?: string; cidade?: string; telefone?: string; usar?: 'propria' | 'contacto' };
type Faturacao = { usar?: 'envio' | 'contacto' | 'outra'; nome?: string; morada?: string; codigo_postal?: string; cidade?: string };
type Contacto = { nome?: string; telefone?: string; email?: string; morada?: string; codigo_postal?: string; cidade?: string };
type Condicoes = { nome_loja: string | null; desconto_percent: number; pagamentos: string[]; morada: Morada | null; contacto: Contacto | null; faturacao: Faturacao | null; nif: string | null; notas: string | null; ativo: boolean };
type Rev = { user_id: string; email: string; condicoes: Condicoes | null };
type Codigo = {
  id: string; codigo: string; descricao: string | null; tipo: 'percent' | 'valor'; valor: number; ambito: 'pedido' | 'produto';
  produto_ids: string[]; parceiro_ids: string[]; inicio: string | null; fim: string | null; max_usos: number | null; usos: number; ativo: boolean;
};
type ProdutoMin = { id: string; nome: string; codigo: string | null; slug: string; parceiros: boolean; parceiro_exclusivo_id: string | null };

const ABAS = [
  { id: 'encomendas', label: '📦 Encomendas' },
  { id: 'parceiros', label: '🤝 Parceiros' },
  { id: 'codigos', label: '🏷️ Códigos & campanhas' },
  { id: 'portes', label: '🚚 Portes' },
  { id: 'ficheiros', label: '📁 Ficheiros' },
] as const;

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Erro.');
  return json;
}

export default function AdminRevendedoresPage() {
  const [aba, setAba] = useState<typeof ABAS[number]['id']>('encomendas');
  useEffect(() => {
    const a = new URLSearchParams(window.location.search).get('aba');
    if (a && ABAS.some(x => x.id === a)) setAba(a as typeof ABAS[number]['id']);
  }, []);
  const [revs, setRevs] = useState<Rev[]>([]);
  const [portes, setPortes] = useState<{ portes_cents: number | null; parceiros_portes_cents: number | null; parceiros_portes_gratis_acima_cents: number | null } | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      const j = await api('/api/admin/revendedores', 'GET');
      setRevs(j.revendedores); setPortes(j.portes); setErro('');
    } catch (e: any) { setErro(e.message); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  return (
    <div style={s.page}>
      <div style={s.wrap}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 style={s.h1}>🤝 Parceiros / Revendedores</h1>
            <p style={{ ...s.sub, margin: 0 }}>Encomendas e propostas, condições de cada parceiro, campanhas exclusivas, portes e ficheiros.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link href="/admin" style={s.btnGhost}>← Admin</Link>
            <Link href="/admin/loja/encomendas" style={s.btnGhost}>Encomendas</Link>
            <Link href="/admin/utilizadores" style={s.btnGhost}>Utilizadores</Link>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 24, flexWrap: 'wrap' }}>
          {ABAS.map(a => (
            <button key={a.id} onClick={() => setAba(a.id)}
              style={{ ...s.btnGhost, background: aba === a.id ? '#1d4ed8' : 'transparent', color: aba === a.id ? '#fff' : '#94a3b8', borderColor: aba === a.id ? '#1d4ed8' : '#1e293b' }}>
              {a.label}
            </button>
          ))}
        </div>

        {erro && <p style={{ color: '#f87171', marginBottom: 16 }}>Erro: {erro} {/relation|column|does not exist/i.test(erro) && '— corre primeiro scripts/sql/revendedores_modulo.sql no Supabase.'}</p>}

        {aba === 'encomendas' && <EncomendasParceiros />}
        {aba === 'parceiros' && <AbaParceiros revs={revs} onGuardado={carregar} />}
        {aba === 'codigos' && <AbaCodigos revs={revs} />}
        {aba === 'portes' && <AbaPortes portes={portes} onGuardado={carregar} />}
        {aba === 'ficheiros' && <div style={{ maxWidth: 900 }}><ParceiroFicheiros modo="admin" /></div>}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────── Parceiros
function AbaParceiros({ revs, onGuardado }: { revs: Rev[]; onGuardado: () => void }) {
  const [aEditar, setAEditar] = useState<string | null>(null);
  if (!revs.length) return (
    <div style={s.card}>
      <p style={{ margin: 0, color: '#cbd5e1' }}>
        Ainda não há contas de parceiro. Em <Link href="/admin/utilizadores" style={{ color: '#60a5fa' }}>Utilizadores</Link>, muda o tipo da conta para
        &quot;Parceiro / Revendedor&quot; e depois define aqui o desconto e os prazos de pagamento.
      </p>
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {revs.map(r => aEditar === r.user_id
        ? <FormParceiro key={r.user_id} rev={r} onFechar={() => setAEditar(null)} onGuardado={() => { setAEditar(null); onGuardado(); }} />
        : (
          <div key={r.user_id} style={{ ...s.card, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontWeight: 700 }}>{r.condicoes?.nome_loja || r.email}</div>
              <div style={{ fontSize: 13, color: '#8a96aa' }}>{r.email}</div>
              {r.condicoes?.contacto?.nome && (
                <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 4 }}>
                  👤 {r.condicoes.contacto.nome}
                  {r.condicoes.contacto.telefone && <> · <a href={`tel:${r.condicoes.contacto.telefone.replace(/\s/g, '')}`} style={{ color: '#60a5fa' }}>{r.condicoes.contacto.telefone}</a></>}
                  {r.condicoes.contacto.email && <> · <a href={`mailto:${r.condicoes.contacto.email}`} style={{ color: '#60a5fa' }}>{r.condicoes.contacto.email}</a></>}
                </div>
              )}
            </div>
            {r.condicoes ? (
              <>
                <span style={s.badge('rgba(52,211,153,0.15)', '#34d399')}>{r.condicoes.desconto_percent}% desconto</span>
                <span style={{ fontSize: 13, color: '#cbd5e1' }}>{r.condicoes.pagamentos.map(prazoLabel).join(' · ')}</span>
                {!r.condicoes.ativo && <span style={s.badge('rgba(248,113,113,0.15)', '#f87171')}>Suspenso</span>}
              </>
            ) : <span style={s.badge('rgba(251,191,36,0.15)', '#fbbf24')}>Por configurar — não pode encomendar</span>}
            <button onClick={() => setAEditar(r.user_id)} style={s.btnGhost}>{r.condicoes ? 'Editar' : 'Configurar'}</button>
          </div>
        ))}
    </div>
  );
}

function FormParceiro({ rev, onFechar, onGuardado }: { rev: Rev; onFechar: () => void; onGuardado: () => void }) {
  const c = rev.condicoes;
  const [f, setF] = useState({
    nome_loja: c?.nome_loja ?? '', desconto_percent: String(c?.desconto_percent ?? 30),
    pagamentos: c?.pagamentos ?? ['pronto'], nif: c?.nif ?? '', notas: c?.notas ?? '', ativo: c?.ativo ?? true,
    morada: { nome: '', morada: '', codigo_postal: '', cidade: '', telefone: '', usar: 'propria', ...(c?.morada ?? {}) } as Required<Morada>,
    faturacao: { usar: 'envio', nome: '', morada: '', codigo_postal: '', cidade: '', ...(c?.faturacao ?? {}) } as Required<Faturacao>,
    contacto: { nome: '', telefone: '', email: '', morada: '', codigo_postal: '', cidade: '', ...(c?.contacto ?? {}) } as Required<Contacto>,
  });
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);

  async function guardar() {
    setAGuardar(true); setErro('');
    try {
      await api('/api/admin/revendedores', 'PUT', { user_id: rev.user_id, ...f, desconto_percent: Number(f.desconto_percent.replace(',', '.')) });
      onGuardado();
    } catch (e: any) { setErro(e.message); }
    setAGuardar(false);
  }
  const togglePag = (p: string) => setF(x => ({ ...x, pagamentos: x.pagamentos.includes(p) ? x.pagamentos.filter(y => y !== p) : [...x.pagamentos, p] }));
  const setM = (k: keyof Morada, v: string) => setF(x => ({ ...x, morada: { ...x.morada, [k]: v } }));
  const setC = (k: keyof Contacto, v: string) => setF(x => ({ ...x, contacto: { ...x.contacto, [k]: v } }));
  const setFat = (k: keyof Faturacao, v: string) => setF(x => ({ ...x, faturacao: { ...x.faturacao, [k]: v } as Required<Faturacao> }));
  const opcao = (ativo: boolean) => ({ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', border: '1px solid #1e293b', borderRadius: 8, cursor: 'pointer', fontSize: 13, background: ativo ? 'rgba(29,78,216,0.2)' : 'transparent' });

  return (
    <div style={{ ...s.card, borderColor: '#1d4ed8' }}>
      <h3 style={{ margin: '0 0 16px' }}>{rev.email}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
        <div><label style={s.label}>Nome da loja</label><input style={s.input} value={f.nome_loja} onChange={e => setF({ ...f, nome_loja: e.target.value })} /></div>
        <div><label style={s.label}>Desconto sobre o PVP (%)</label><input style={s.input} value={f.desconto_percent} inputMode="decimal" onChange={e => setF({ ...f, desconto_percent: e.target.value })} /></div>
        <div><label style={s.label}>NIF</label><input style={s.input} value={f.nif} onChange={e => setF({ ...f, nif: e.target.value })} /></div>
      </div>
      <label style={s.label}>Formas de pagamento disponíveis</label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {PRAZOS.map(p => (
          <label key={p} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', border: '1px solid #1e293b', borderRadius: 8, cursor: 'pointer', fontSize: 13, background: f.pagamentos.includes(p) ? 'rgba(29,78,216,0.2)' : 'transparent' }}>
            <input type="checkbox" checked={f.pagamentos.includes(p)} onChange={() => togglePag(p)} /> {prazoLabel(p)}
          </label>
        ))}
      </div>
      <label style={s.label}>Pessoa de contacto</label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
        <input style={s.input} placeholder="Nome" value={f.contacto.nome} onChange={e => setC('nome', e.target.value)} />
        <input style={s.input} placeholder="Telefone / telemóvel" inputMode="tel" value={f.contacto.telefone} onChange={e => setC('telefone', e.target.value)} />
        <input style={s.input} placeholder="Email" type="email" value={f.contacto.email} onChange={e => setC('email', e.target.value)} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 8, marginBottom: 18 }}>
        <input style={s.input} placeholder="Morada" value={f.contacto.morada} onChange={e => setC('morada', e.target.value)} />
        <input style={s.input} placeholder="Código postal" value={f.contacto.codigo_postal} onChange={e => setC('codigo_postal', e.target.value)} />
        <input style={s.input} placeholder="Cidade" value={f.contacto.cidade} onChange={e => setC('cidade', e.target.value)} />
      </div>
      <label style={s.label}>🚚 Morada de entrega (pré-preenchida no pedido)</label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <label style={opcao(f.morada.usar === 'contacto')}><input type="radio" checked={f.morada.usar === 'contacto'} onChange={() => setM('usar', 'contacto')} /> Igual à do contacto</label>
        <label style={opcao(f.morada.usar !== 'contacto')}><input type="radio" checked={f.morada.usar !== 'contacto'} onChange={() => setM('usar', 'propria')} /> Outra morada</label>
      </div>
      {f.morada.usar !== 'contacto' && (<>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8, marginBottom: 8 }}>
          <input style={s.input} placeholder="Nome / loja" value={f.morada.nome} onChange={e => setM('nome', e.target.value)} />
          <input style={s.input} placeholder="Morada" value={f.morada.morada} onChange={e => setM('morada', e.target.value)} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
          <input style={s.input} placeholder="Código postal" value={f.morada.codigo_postal} onChange={e => setM('codigo_postal', e.target.value)} />
          <input style={s.input} placeholder="Cidade" value={f.morada.cidade} onChange={e => setM('cidade', e.target.value)} />
          <input style={s.input} placeholder="Telefone" value={f.morada.telefone} onChange={e => setM('telefone', e.target.value)} />
        </div>
      </>)}
      <div style={{ marginBottom: 18 }} />

      <label style={s.label}>🧾 Morada de faturação (NIF acima)</label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <label style={opcao(f.faturacao.usar === 'envio')}><input type="radio" checked={f.faturacao.usar === 'envio'} onChange={() => setFat('usar', 'envio')} /> Igual à de entrega</label>
        <label style={opcao(f.faturacao.usar === 'contacto')}><input type="radio" checked={f.faturacao.usar === 'contacto'} onChange={() => setFat('usar', 'contacto')} /> Igual à do contacto</label>
        <label style={opcao(f.faturacao.usar === 'outra')}><input type="radio" checked={f.faturacao.usar === 'outra'} onChange={() => setFat('usar', 'outra')} /> Outra morada</label>
      </div>
      {f.faturacao.usar === 'outra' && (<>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8, marginBottom: 8 }}>
          <input style={s.input} placeholder="Nome / empresa" value={f.faturacao.nome} onChange={e => setFat('nome', e.target.value)} />
          <input style={s.input} placeholder="Morada" value={f.faturacao.morada} onChange={e => setFat('morada', e.target.value)} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <input style={s.input} placeholder="Código postal" value={f.faturacao.codigo_postal} onChange={e => setFat('codigo_postal', e.target.value)} />
          <input style={s.input} placeholder="Cidade" value={f.faturacao.cidade} onChange={e => setFat('cidade', e.target.value)} />
        </div>
      </>)}
      <div style={{ marginBottom: 14 }} />
      <label style={s.label}>Notas internas</label>
      <textarea style={{ ...s.input, marginBottom: 14 }} rows={2} value={f.notas} onChange={e => setF({ ...f, notas: e.target.value })} />
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, marginBottom: 16 }}>
        <input type="checkbox" checked={f.ativo} onChange={e => setF({ ...f, ativo: e.target.checked })} /> Ativo (pode fazer encomendas)
      </label>
      {erro && <p style={{ color: '#f87171', fontSize: 13 }}>{erro}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={guardar} disabled={aGuardar} style={s.btn}>{aGuardar ? 'A guardar…' : 'Guardar'}</button>
        <button onClick={onFechar} style={s.btnGhost}>Cancelar</button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────── Códigos
const CODIGO_VAZIO = { id: '', codigo: '', descricao: '', tipo: 'percent' as 'percent' | 'valor', valor: '10', ambito: 'pedido' as 'pedido' | 'produto', produto_ids: [] as string[], parceiro_ids: [] as string[], inicio: '', fim: '', max_usos: '', ativo: true };

function AbaCodigos({ revs }: { revs: Rev[] }) {
  const [codigos, setCodigos] = useState<Codigo[]>([]);
  const [produtos, setProdutos] = useState<ProdutoMin[]>([]);
  const [f, setF] = useState(CODIGO_VAZIO);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState('');
  const [filtroProd, setFiltroProd] = useState('');

  const carregar = useCallback(async () => {
    try { const j = await api('/api/admin/revendedores/codigos', 'GET'); setCodigos(j.codigos); setProdutos(j.produtos); }
    catch (e: any) { setErro(e.message); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  function editar(c: Codigo) {
    setF({
      id: c.id, codigo: c.codigo, descricao: c.descricao ?? '', tipo: c.tipo,
      valor: c.tipo === 'valor' ? (c.valor / 100).toFixed(2) : String(c.valor), ambito: c.ambito,
      produto_ids: c.produto_ids, parceiro_ids: c.parceiro_ids,
      inicio: c.inicio?.slice(0, 10) ?? '', fim: c.fim?.slice(0, 10) ?? '', max_usos: c.max_usos != null ? String(c.max_usos) : '', ativo: c.ativo,
    });
    setAberto(true); setErro('');
  }

  async function guardar() {
    setErro('');
    try {
      const valor = f.tipo === 'valor' ? Math.round(Number(f.valor.replace(',', '.')) * 100) : Number(f.valor);
      await api('/api/admin/revendedores/codigos', 'POST', {
        ...f, id: f.id || undefined, valor,
        inicio: f.inicio ? new Date(`${f.inicio}T00:00:00`).toISOString() : null,
        fim: f.fim ? new Date(`${f.fim}T23:59:59`).toISOString() : null,
      });
      setAberto(false); setF(CODIGO_VAZIO); carregar();
    } catch (e: any) { setErro(e.message); }
  }

  async function apagar(c: Codigo) {
    if (!confirm(`Apagar o código ${c.codigo}?`)) return;
    try { await api(`/api/admin/revendedores/codigos?id=${c.id}`, 'DELETE'); carregar(); } catch (e: any) { alert(e.message); }
  }

  const toggle = (k: 'produto_ids' | 'parceiro_ids', id: string) =>
    setF(x => ({ ...x, [k]: x[k].includes(id) ? x[k].filter(y => y !== id) : [...x[k], id] }));
  const nomeRev = (id: string) => { const r = revs.find(x => x.user_id === id); return r?.condicoes?.nome_loja || r?.email || '?'; };
  const prodFiltrados = produtos.filter(p => !filtroProd || `${p.nome} ${p.codigo ?? ''}`.toLowerCase().includes(filtroProd.toLowerCase()));

  return (
    <div>
      {!aberto && <button onClick={() => { setF(CODIGO_VAZIO); setAberto(true); setErro(''); }} style={{ ...s.btn, marginBottom: 16 }}>+ Novo código / campanha</button>}

      {aberto && (
        <div style={{ ...s.card, borderColor: '#1d4ed8', marginBottom: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 14, marginBottom: 14 }}>
            <div><label style={s.label}>Código</label><input style={{ ...s.input, textTransform: 'uppercase' }} value={f.codigo} onChange={e => setF({ ...f, codigo: e.target.value })} placeholder="NATAL10" /></div>
            <div><label style={s.label}>Descrição (o parceiro vê)</label><input style={s.input} value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} placeholder="Campanha de Natal: −10% em todo o pedido" /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div>
              <label style={s.label}>Tipo de desconto</label>
              <select style={s.input} value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value as any })}>
                <option value="percent">Percentagem (%)</option>
                <option value="valor">Valor fixo (€)</option>
              </select>
            </div>
            <div><label style={s.label}>{f.tipo === 'percent' ? 'Desconto (%)' : 'Desconto (€)'}</label><input style={s.input} value={f.valor} inputMode="decimal" onChange={e => setF({ ...f, valor: e.target.value })} /></div>
            <div>
              <label style={s.label}>Aplica-se a</label>
              <select style={s.input} value={f.ambito} onChange={e => setF({ ...f, ambito: e.target.value as any })}>
                <option value="pedido">Todo o pedido</option>
                <option value="produto">Só a certos produtos</option>
              </select>
            </div>
          </div>
          {f.tipo === 'valor' && <p style={{ fontSize: 12, color: '#8a96aa', margin: '-6px 0 14px' }}>{f.ambito === 'pedido' ? 'Valor descontado no total do pedido.' : 'Valor descontado em cada unidade dos produtos escolhidos.'}</p>}

          {f.ambito === 'produto' && (
            <div style={{ marginBottom: 14 }}>
              <label style={s.label}>Produtos ({f.produto_ids.length} escolhidos)</label>
              <input style={{ ...s.input, marginBottom: 8 }} placeholder="Filtrar produtos" value={filtroProd} onChange={e => setFiltroProd(e.target.value)} />
              <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid #1e293b', borderRadius: 8, padding: 8 }}>
                {prodFiltrados.map(p => (
                  <label key={p.id} style={{ display: 'flex', gap: 8, fontSize: 13, padding: '4px 0', cursor: 'pointer' }}>
                    <input type="checkbox" checked={f.produto_ids.includes(p.id)} onChange={() => toggle('produto_ids', p.id)} />
                    <span style={{ color: '#60a5fa', minWidth: 80 }}>{(p.codigo || p.slug).toUpperCase()}</span> {p.nome}
                    {!p.parceiros && !p.parceiro_exclusivo_id && <span style={{ color: '#fbbf24' }}>(não está no catálogo de parceiros)</span>}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div style={{ marginBottom: 14 }}>
            <label style={s.label}>Parceiros ({f.parceiro_ids.length ? `${f.parceiro_ids.length} escolhidos` : 'todos'})</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {revs.map(r => (
                <label key={r.user_id} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, padding: '6px 10px', border: '1px solid #1e293b', borderRadius: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={f.parceiro_ids.includes(r.user_id)} onChange={() => toggle('parceiro_ids', r.user_id)} />
                  {r.condicoes?.nome_loja || r.email}
                </label>
              ))}
            </div>
            <p style={{ fontSize: 12, color: '#8a96aa', margin: '6px 0 0' }}>Sem nenhum escolhido, o código serve a todos os parceiros.</p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div><label style={s.label}>Início</label><input type="date" style={s.input} value={f.inicio} onChange={e => setF({ ...f, inicio: e.target.value })} /></div>
            <div><label style={s.label}>Fim</label><input type="date" style={s.input} value={f.fim} onChange={e => setF({ ...f, fim: e.target.value })} /></div>
            <div><label style={s.label}>Máx. utilizações</label><input style={s.input} value={f.max_usos} inputMode="numeric" placeholder="sem limite" onChange={e => setF({ ...f, max_usos: e.target.value })} /></div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, marginBottom: 16 }}>
            <input type="checkbox" checked={f.ativo} onChange={e => setF({ ...f, ativo: e.target.checked })} /> Ativo
          </label>
          {erro && <p style={{ color: '#f87171', fontSize: 13 }}>{erro}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={guardar} style={s.btn}>Guardar</button>
            <button onClick={() => setAberto(false)} style={s.btnGhost}>Cancelar</button>
          </div>
        </div>
      )}

      <div style={s.tableWrap}>
        <table style={s.table}>
          <thead style={s.thead}><tr>
            <th style={s.th}>Código</th><th style={s.th}>Desconto</th><th style={s.th}>Aplica-se a</th><th style={s.th}>Parceiros</th><th style={s.th}>Validade</th><th style={s.th}>Usos</th><th style={s.th}></th>
          </tr></thead>
          <tbody>
            {!codigos.length && <tr><td style={s.td} colSpan={7}>Ainda não há códigos.</td></tr>}
            {codigos.map(c => (
              <tr key={c.id} style={{ opacity: c.ativo ? 1 : 0.5 }}>
                <td style={s.td}><strong style={{ color: '#fbbf24' }}>{c.codigo}</strong>{c.descricao && <div style={{ fontSize: 12, color: '#8a96aa' }}>{c.descricao}</div>}</td>
                <td style={s.td}>{c.tipo === 'percent' ? `${c.valor}%` : eur(c.valor)}</td>
                <td style={s.td}>{c.ambito === 'pedido' ? 'Todo o pedido' : `${c.produto_ids.length} produto(s)`}</td>
                <td style={s.td}>{c.parceiro_ids.length ? c.parceiro_ids.map(nomeRev).join(', ') : 'Todos'}</td>
                <td style={s.td}>{c.inicio || c.fim ? `${c.inicio ? new Date(c.inicio).toLocaleDateString('pt-PT') : '…'} → ${c.fim ? new Date(c.fim).toLocaleDateString('pt-PT') : '…'}` : '—'}</td>
                <td style={s.td}>{c.usos}{c.max_usos != null ? ` / ${c.max_usos}` : ''}</td>
                <td style={{ ...s.td, whiteSpace: 'nowrap' }}>
                  <button onClick={() => editar(c)} style={{ ...s.btnGhost, padding: '6px 10px', marginRight: 6 }}>Editar</button>
                  <button onClick={() => apagar(c)} style={s.btnDanger}>Apagar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────── Portes
function AbaPortes({ portes, onGuardado }: { portes: { portes_cents: number | null; parceiros_portes_cents: number | null; parceiros_portes_gratis_acima_cents: number | null } | null; onGuardado: () => void }) {
  const euros = (c: number | null | undefined) => (c == null ? '' : (c / 100).toFixed(2));
  const [valor, setValor] = useState(euros(portes?.parceiros_portes_cents));
  const [limiar, setLimiar] = useState(euros(portes?.parceiros_portes_gratis_acima_cents ?? 5000));
  const [msg, setMsg] = useState('');
  useEffect(() => { setValor(euros(portes?.parceiros_portes_cents)); setLimiar(euros(portes?.parceiros_portes_gratis_acima_cents ?? 5000)); }, [portes]);

  async function guardar() {
    setMsg('');
    const cents = (t: string) => (t.trim() === '' ? null : Math.round(Number(t.replace(',', '.')) * 100));
    try {
      await api('/api/admin/revendedores', 'POST', { acao: 'portes', parceiros_portes_cents: cents(valor), parceiros_portes_gratis_acima_cents: cents(limiar) });
      setMsg('Guardado.'); onGuardado();
    } catch (e: any) { setMsg(e.message); }
  }

  return (
    <div style={{ ...s.card, maxWidth: 560 }}>
      <p style={{ marginTop: 0, color: '#cbd5e1', fontSize: 14 }}>
        As encomendas de parceiros têm portes <strong>grátis em pronto pagamento</strong> ou quando o valor das peças (depois de descontos) chega ao limiar.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
        <div>
          <label style={s.label}>Portes (€)</label>
          <input style={s.input} value={valor} inputMode="decimal" onChange={e => setValor(e.target.value)} placeholder={`vazio = portes da loja (${eur(portes?.portes_cents ?? 0)})`} />
        </div>
        <div>
          <label style={s.label}>Grátis a partir de (€)</label>
          <input style={s.input} value={limiar} inputMode="decimal" onChange={e => setLimiar(e.target.value)} placeholder="vazio = só a pronto" />
        </div>
      </div>
      <button onClick={guardar} style={s.btn}>Guardar</button>
      {msg && <span style={{ marginLeft: 12, fontSize: 13, color: msg === 'Guardado.' ? '#4ade80' : '#f87171' }}>{msg}</span>}
    </div>
  );
}
