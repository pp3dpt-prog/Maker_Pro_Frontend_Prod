'use client';
// Pedido de orçamento (admin): mudar o estado e cronologia de notas datadas com anexos,
// cada uma podendo ser enviada ao cliente por email.
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { confirmar } from '@/lib/admin/dialogo';

export const ESTADOS_PEDIDO: { valor: string; label: string }[] = [
  { valor: 'pendente_orcamento', label: 'Pendente' },
  { valor: 'orcamento_enviado', label: 'Orçamento enviado' },
  { valor: 'aceite', label: 'Aceite' },
  { valor: 'recusado', label: 'Recusado' },
  { valor: 'aguardar_pecas', label: 'A aguardar peças' },
  { valor: 'em_producao', label: 'Em produção / reparação' },
  { valor: 'enviado', label: 'Enviado ao cliente' },
  { valor: 'concluido', label: 'Concluído' },
  { valor: 'cancelado', label: 'Cancelado' },
];
const labelEstado = (v: string) => ESTADOS_PEDIDO.find(e => e.valor === v)?.label ?? v;

type Anexo = { path: string; nome: string; tipo: string; tamanho: number; url: string | null };
type Nota = { id: string; texto: string; anexos: Anexo[]; enviado_em: string | null; enviado_para: string | null; visivel_cliente: boolean; criado_em: string };

const input: React.CSSProperties = {
  width: '100%', background: '#080c10', border: '1px solid #1e293b', borderRadius: 8,
  padding: '10px 12px', color: '#f1f5f9', fontSize: 14, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit',
};
const btn = (cor: string, cheio = true): React.CSSProperties => ({
  padding: '9px 14px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer',
  background: cheio ? cor : 'transparent', color: cheio ? '#fff' : cor, border: cheio ? 'none' : `1px solid ${cor}55`,
});
const hoje = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD na hora local
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function EstadoPedido({ pedidoId, estado, onChange }: { pedidoId: string; estado: string; onChange: () => void }) {
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState('');
  async function mudar(novo: string) {
    if (novo === estado) return;
    setAGuardar(true); setErro('');
    const res = await fetch(`/api/admin/pedido/${pedidoId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: novo, de_label: labelEstado(estado), para_label: labelEstado(novo) }),
    });
    setAGuardar(false);
    if (!res.ok) { setErro((await res.json().catch(() => ({}))).error || 'Erro ao mudar o estado.'); return; }
    onChange();
  }
  return (
    <div>
      <select value={estado} disabled={aGuardar} onChange={e => mudar(e.target.value)} style={{ ...input, cursor: 'pointer' }}>
        {!ESTADOS_PEDIDO.some(e => e.valor === estado) && <option value={estado}>{estado}</option>}
        {ESTADOS_PEDIDO.map(e => <option key={e.valor} value={e.valor}>{e.label}</option>)}
      </select>
      {erro && <p style={{ color: '#f87171', fontSize: 12, margin: '6px 0 0' }}>{erro}</p>}
    </div>
  );
}

export default function NotasPedido({ pedidoId, emailCliente, atualizar }: { pedidoId: string; emailCliente: string; atualizar: number }) {
  const [notas, setNotas] = useState<Nota[]>([]);
  const [texto, setTexto] = useState('');
  const [data, setData] = useState(hoje());
  const [ficheiros, setFicheiros] = useState<File[]>([]);
  const [visivel, setVisivel] = useState(true);
  const [aGuardar, setAGuardar] = useState<'' | 'guardar' | 'enviar'>('');
  const [aEnviar, setAEnviar] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; txt: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function carregar() {
    const res = await fetch(`/api/admin/pedido/${pedidoId}/notas`);
    if (res.ok) setNotas((await res.json()).notas);
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pedidoId, atualizar]);

  const post = (body: object) => fetch(`/api/admin/pedido/${pedidoId}/notas`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).then(async r => ({ ok: r.ok, json: await r.json().catch(() => ({})) }));

  function resultadoEnvio(json: any): { ok: boolean; txt: string } {
    if (json.erroEnvio) return { ok: false, txt: `Nota guardada, mas o email falhou: ${json.erroEnvio}` };
    if (json.aviso) return { ok: true, txt: `✓ ${json.aviso}` };
    if (json.enviadoPara) return { ok: true, txt: `✓ Enviada para ${json.enviadoPara}` };
    return { ok: true, txt: '✓ Nota guardada' };
  }

  async function guardar(enviar: boolean) {
    setMsg(null);
    if (!texto.trim() && !ficheiros.length) { setMsg({ ok: false, txt: 'Escreve uma nota ou junta um anexo.' }); return; }
    if (enviar && !await confirmar(`Enviar esta nota${ficheiros.length ? ` e ${ficheiros.length} anexo${ficheiros.length > 1 ? 's' : ''}` : ''} ao cliente (${emailCliente}) por email?`, { ok: 'Enviar' })) return;
    setAGuardar(enviar ? 'enviar' : 'guardar');
    try {
      const anexos: Omit<Anexo, 'url'>[] = [];
      for (const f of ficheiros) {
        const prep = await post({ acao: 'preparar_anexo', nome: f.name, tamanho: f.size });
        if (!prep.ok) throw new Error(prep.json.error || `Erro ao preparar "${f.name}".`);
        const { error } = await supabase.storage.from(prep.json.bucket)
          .uploadToSignedUrl(prep.json.path, prep.json.token, f, { contentType: f.type || 'application/octet-stream' });
        if (error) throw new Error(`Erro ao carregar "${f.name}": ${error.message}`);
        anexos.push({ path: prep.json.path, nome: f.name, tipo: f.type, tamanho: f.size });
      }
      const r = await post({ acao: 'criar', texto, anexos, data, enviar, visivel_cliente: visivel || enviar });
      if (!r.ok) throw new Error(r.json.error || 'Erro ao guardar a nota.');
      setMsg(resultadoEnvio(r.json));
      setTexto(''); setFicheiros([]); setData(hoje());
      if (fileRef.current) fileRef.current.value = '';
      carregar();
    } catch (e) {
      setMsg({ ok: false, txt: e instanceof Error ? e.message : 'Erro.' });
    } finally {
      setAGuardar('');
    }
  }

  async function enviar(n: Nota) {
    const reenvio = n.enviado_em ? ' novamente' : '';
    if (!await confirmar(`Enviar${reenvio} esta nota ao cliente (${emailCliente}) por email?`, { ok: 'Enviar' })) return;
    setAEnviar(n.id); setMsg(null);
    const r = await post({ acao: 'enviar', nota_id: n.id });
    setAEnviar(null);
    setMsg(r.ok ? resultadoEnvio(r.json) : { ok: false, txt: r.json.error || 'Erro ao enviar.' });
    carregar();
  }

  async function alternarVisivel(n: Nota) {
    const r = await post({ acao: 'visibilidade', nota_id: n.id, visivel: !n.visivel_cliente });
    if (!r.ok) setMsg({ ok: false, txt: r.json.error || 'Erro.' });
    carregar();
  }

  async function apagar(n: Nota) {
    if (!await confirmar(`Apagar esta nota${n.anexos.length ? ' e os anexos' : ''}? Não dá para desfazer.`, { ok: 'Apagar', perigo: true })) return;
    const r = await post({ acao: 'apagar', nota_id: n.id });
    if (!r.ok) setMsg({ ok: false, txt: r.json.error || 'Erro ao apagar.' });
    carregar();
  }

  const ocupado = aGuardar !== '';
  return (
    <div>
      {/* Nova nota */}
      <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: 10, marginBottom: 10 }}>
        <input type="date" value={data} onChange={e => setData(e.target.value)} style={input} />
        <div style={{ fontSize: 12, color: '#8a96aa', alignSelf: 'center' }}>Data da nota (hoje por omissão)</div>
      </div>
      <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={4} placeholder="Nota: ponto de situação, pergunta ao cliente, alteração combinada…"
        style={{ ...input, resize: 'vertical' }} />
      <div style={{ marginTop: 10 }}>
        <input ref={fileRef} type="file" multiple accept="image/*,.pdf,.stl,.3mf,.zip,.txt,.doc,.docx"
          onChange={e => setFicheiros(Array.from(e.target.files ?? []))}
          style={{ fontSize: 13, color: '#cbd5e1' }} />
        {ficheiros.length > 0 && (
          <div style={{ fontSize: 12, color: '#8a96aa', marginTop: 6 }}>
            📎 {ficheiros.map(f => `${f.name} (${kb(f.size)})`).join(' · ')}
          </div>
        )}
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#cbd5e1', marginTop: 12 }}>
        <input type="checkbox" checked={visivel} onChange={e => setVisivel(e.target.checked)} />
        Mostrar no dashboard do cliente (registo da reparação)
      </label>
      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button type="button" disabled={ocupado} onClick={() => guardar(false)} style={btn('#93c5fd', false)}>
          {aGuardar === 'guardar' ? 'A guardar…' : '💾 Guardar nota'}
        </button>
        <button type="button" disabled={ocupado} onClick={() => guardar(true)} style={btn('#1d4ed8')}>
          {aGuardar === 'enviar' ? 'A enviar…' : '✉️ Guardar e enviar ao cliente'}
        </button>
      </div>
      {msg && <p style={{ fontSize: 13, margin: '10px 0 0', color: msg.ok ? '#86efac' : '#f87171' }}>{msg.txt}</p>}

      {/* Cronologia */}
      <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {notas.length === 0 && <p style={{ color: '#475569', fontStyle: 'italic', fontSize: 14, margin: 0 }}>Ainda sem notas.</p>}
        {notas.map(n => (
          <div key={n.id} style={{ borderLeft: `3px solid ${n.enviado_em ? '#1d4ed8' : '#334155'}`, paddingLeft: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
                {new Date(n.criado_em).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' })}
              </span>
              {n.enviado_em
                ? <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: '#1e3a5f', color: '#93c5fd' }}>
                    ✉️ Enviada {new Date(n.enviado_em).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    {n.enviado_para && n.enviado_para !== emailCliente ? ` (para ${n.enviado_para}, reencaminhar)` : ''}
                  </span>
                : n.visivel_cliente
                  ? <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: '#14532d', color: '#86efac' }}>👁 No dashboard do cliente</span>
                  : <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: '#1e293b', color: '#94a3b8' }}>Interna</span>}
              {n.enviado_em && n.visivel_cliente && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: '#14532d', color: '#86efac' }}>👁 No dashboard</span>}
              <span style={{ flex: 1 }} />
              <button type="button" disabled={aEnviar === n.id} onClick={() => enviar(n)}
                style={{ background: 'none', border: 'none', color: '#93c5fd', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                {aEnviar === n.id ? 'A enviar…' : n.enviado_em ? 'Reenviar' : '✉️ Enviar ao cliente'}
              </button>
              <button type="button" onClick={() => alternarVisivel(n)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                {n.visivel_cliente ? 'Ocultar ao cliente' : '👁 Mostrar ao cliente'}
              </button>
              <button type="button" onClick={() => apagar(n)} title="Apagar nota"
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: 14 }}>🗑</button>
            </div>
            {n.texto && <div style={{ marginTop: 6, whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.55, color: '#e2e8f0' }}>{n.texto}</div>}
            {n.anexos.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {n.anexos.map(a => a.tipo.startsWith('image/') && a.url ? (
                  <a key={a.path} href={a.url} target="_blank" rel="noreferrer" title={a.nome}>
                    <img src={a.url} alt={a.nome} style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 8, border: '1px solid #1e293b' }} />
                  </a>
                ) : (
                  <a key={a.path} href={a.url ?? undefined} target="_blank" rel="noreferrer"
                    style={{ fontSize: 12, color: '#93c5fd', padding: '6px 10px', border: '1px solid #1e293b', borderRadius: 8, textDecoration: 'none' }}>
                    📎 {a.nome} <span style={{ color: '#64748b' }}>({kb(a.tamanho)})</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
