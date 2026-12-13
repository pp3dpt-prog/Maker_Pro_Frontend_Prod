'use client';
// Cliente de um pedido/reparação (admin): procurar e associar uma conta do pp3d.pt (o pedido
// passa a aparecer no dashboard do cliente) ou um contacto de pedidos anteriores (cliente sem conta),
// e editar os dados de contacto.
import { useEffect, useRef, useState } from 'react';

export type Conta = { id: string; email: string; nome: string; nif?: string; tipo?: string };
export type Contacto = { nome: string; email: string; telefone: string; empresa: string; morada: string };

const input: React.CSSProperties = {
  width: '100%', background: '#080c10', border: '1px solid #1e293b', borderRadius: 8,
  padding: '10px 12px', color: '#f1f5f9', fontSize: 14, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit',
};
const label: React.CSSProperties = {
  display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8a96aa', marginBottom: 6,
};

/** Caixa de pesquisa de clientes: contas registadas e contactos de pedidos anteriores. */
export function ProcurarCliente({ onConta, onContacto }: { onConta: (c: Conta) => void; onContacto: (c: Contacto) => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ contas: Conta[]; contactos: Contacto[] } | null>(null);
  const [aProcurar, setAProcurar] = useState(false);
  const pedido = useRef(0);

  useEffect(() => {
    const termo = q.trim();
    if (termo.length < 2) { setRes(null); return; }
    const n = ++pedido.current;
    const t = setTimeout(async () => {
      setAProcurar(true);
      const r = await fetch(`/api/admin/clientes?q=${encodeURIComponent(termo)}`).then(x => x.ok ? x.json() : null).catch(() => null);
      if (n !== pedido.current) return;
      setAProcurar(false);
      setRes(r ?? { contas: [], contactos: [] });
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const item: React.CSSProperties = {
    display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px', background: 'transparent', border: 'none',
    borderTop: '1px solid #1e293b', color: '#f1f5f9', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13,
  };
  const fechar = () => { setQ(''); setRes(null); };

  return (
    <div style={{ position: 'relative' }}>
      <input value={q} onChange={e => setQ(e.target.value)} style={input} placeholder="🔍 Procurar cliente por nome, email, telefone ou NIF…" />
      {(res || aProcurar) && (
        <div style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, top: '100%', marginTop: 4, background: '#0b1220', border: '1px solid #334155', borderRadius: 10, maxHeight: 340, overflowY: 'auto', boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}>
          {aProcurar && !res && <p style={{ margin: 0, padding: 12, fontSize: 13, color: '#8a96aa' }}>A procurar…</p>}
          {res && !res.contas.length && !res.contactos.length && <p style={{ margin: 0, padding: 12, fontSize: 13, color: '#8a96aa' }}>Nenhum cliente encontrado. Preenche os dados à mão.</p>}
          {!!res?.contas.length && <p style={{ margin: 0, padding: '8px 12px 4px', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', color: '#67e8f9' }}>CONTAS NO PP3D.PT</p>}
          {res?.contas.map(c => (
            <button key={c.id} type="button" style={item} onClick={() => { onConta(c); fechar(); }}>
              <strong>{c.nome || c.email}</strong>
              <span style={{ color: '#8a96aa' }}>{c.nome ? ` · ${c.email}` : ''}{c.nif ? ` · NIF ${c.nif}` : ''}</span>
            </button>
          ))}
          {!!res?.contactos.length && <p style={{ margin: 0, padding: '8px 12px 4px', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', color: '#fbbf24' }}>CLIENTES DE PEDIDOS ANTERIORES</p>}
          {res?.contactos.map((c, i) => (
            <button key={i} type="button" style={item} onClick={() => { onContacto(c); fechar(); }}>
              <strong>{c.nome}</strong>
              <span style={{ color: '#8a96aa' }}>{[c.empresa, c.email, c.telefone].filter(Boolean).map(s => ` · ${s}`).join('')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Mostra a conta associada (ou "sem conta") com botão para desassociar. */
export function ContaAssociada({ conta, onRemover }: { conta: Conta | null; onRemover: () => void }) {
  return conta ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: '#082f49', border: '1px solid #0e7490' }}>
      <span style={{ fontSize: 13, color: '#e0f2fe', flex: 1 }}>
        👤 Conta: <strong>{conta.nome || conta.email}</strong>{conta.nome ? <span style={{ color: '#7dd3fc' }}> · {conta.email}</span> : null}
        <span style={{ display: 'block', fontSize: 11, color: '#7dd3fc' }}>Este pedido aparece no dashboard do cliente.</span>
      </span>
      <button type="button" onClick={onRemover} style={{ padding: '6px 10px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', background: 'transparent', color: '#fca5a5', border: '1px solid #7f1d1d' }}>
        Desassociar
      </button>
    </div>
  ) : (
    <div style={{ padding: '10px 12px', borderRadius: 10, background: '#1c1917', border: '1px solid #44403c', fontSize: 13, color: '#d6d3d1' }}>
      Sem conta associada — o pedido só aparece no admin. Procura o cliente acima para o associar.
    </div>
  );
}

/** Campos de contacto (nome, email, telefone, empresa, morada). */
export function CamposContacto({ v, set }: { v: Contacto; set: (p: Partial<Contacto>) => void }) {
  const campo = (k: keyof Contacto, titulo: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label style={label}>{titulo}</label>
      <input value={v[k]} onChange={e => set({ [k]: e.target.value } as Partial<Contacto>)} style={input} {...extra} />
    </div>
  );
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
      {campo('nome', 'Nome *', { required: true })}
      {campo('empresa', 'Empresa')}
      {campo('email', 'Email', { type: 'email', placeholder: 'para enviar notas ao cliente' })}
      {campo('telefone', 'Telefone')}
      <div style={{ gridColumn: '1 / -1' }}>{campo('morada', 'Morada')}</div>
    </div>
  );
}

/** Secção "Cliente" no detalhe do pedido (admin). */
export default function ClientePedido({ pedido, onGuardado }: {
  pedido: { id: string; contacto_nome: string; contacto_email: string; contacto_telefone: string; empresa: string | null; morada_envio: string | null; morada_faturacao: string | null };
  onGuardado: () => void;
}) {
  const inicialContacto = (): Contacto => ({
    nome: pedido.contacto_nome ?? '', email: pedido.contacto_email ?? '', telefone: pedido.contacto_telefone ?? '',
    empresa: pedido.empresa ?? '', morada: pedido.morada_envio ?? pedido.morada_faturacao ?? '',
  });
  const [contacto, setContacto] = useState<Contacto>(inicialContacto);
  const [conta, setConta] = useState<Conta | null>(null);
  const [contaOrig, setContaOrig] = useState<string | null>(null);
  const [carregado, setCarregado] = useState(false);
  const [estado, setEstado] = useState<'' | 'a_guardar' | 'guardado'>('');
  const [erro, setErro] = useState('');

  useEffect(() => { setContacto(inicialContacto()); }, [pedido.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    fetch(`/api/admin/pedido/${pedido.id}/cliente`).then(r => r.ok ? r.json() : null).then(j => {
      setConta(j?.conta ?? null); setContaOrig(j?.conta?.id ?? null); setCarregado(true);
    });
  }, [pedido.id]);

  const alterado = carregado && ((conta?.id ?? null) !== contaOrig || JSON.stringify(contacto) !== JSON.stringify(inicialContacto()));

  async function guardar() {
    setEstado('a_guardar'); setErro('');
    const res = await fetch(`/api/admin/pedido/${pedido.id}/cliente`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conta_id: conta?.id ?? null, contacto }),
    });
    if (!res.ok) { setEstado(''); setErro((await res.json().catch(() => ({}))).error || 'Erro ao guardar.'); return; }
    setContaOrig(conta?.id ?? null);
    setEstado('guardado');
    onGuardado();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <ProcurarCliente
        onConta={c => { setConta(c); setContacto(x => ({ ...x, nome: c.nome || x.nome || c.email, email: c.email || x.email })); setEstado(''); }}
        onContacto={c => { setContacto(c); setEstado(''); }}
      />
      {carregado && <ContaAssociada conta={conta} onRemover={() => { setConta(null); setEstado(''); }} />}
      <CamposContacto v={contacto} set={p => { setContacto(x => ({ ...x, ...p })); setEstado(''); }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button type="button" onClick={guardar} disabled={!alterado || estado === 'a_guardar'}
          style={{ padding: '10px 18px', borderRadius: 8, fontSize: 13, fontWeight: 700, border: 'none',
            cursor: alterado ? 'pointer' : 'default', background: alterado ? '#1d4ed8' : '#1e293b', color: alterado ? '#fff' : '#64748b' }}>
          {estado === 'a_guardar' ? 'A guardar…' : 'Guardar cliente'}
        </button>
        {estado === 'guardado' && !alterado && <span style={{ fontSize: 13, color: '#86efac' }}>✓ Guardado</span>}
        {alterado && estado !== 'a_guardar' && <span style={{ fontSize: 12, color: '#fbbf24' }}>Alterações por guardar</span>}
        {erro && <span style={{ fontSize: 13, color: '#f87171' }}>{erro}</span>}
      </div>
    </div>
  );
}
