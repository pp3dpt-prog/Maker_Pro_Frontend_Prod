'use client';
// Ficheiros partilhados entre a pp3d e os Parceiros/Revendedores.
// Usado no painel do parceiro (/dashboard) e no admin (/admin/loja/parceiros/ficheiros).
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

type Ficheiro = {
  id: string;
  parceiro_id: string | null;
  enviado_por: string | null;
  origem: 'parceiro' | 'admin';
  nome: string;
  descricao: string | null;
  tamanho: number | null;
  tipo_mime: string | null;
  created_at: string;
};

export type ParceiroOpcao = { id: string; email: string };

const MAX_MB = 50;
const ACEITES = '.png,.jpg,.jpeg,.webp,.gif,.svg,.heic,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.stl,.3mf,.obj,.step,.stp,.scad,.dxf,.ai,.eps,.zip,.rar,.7z,.mp4,.mov';

function tamanhoTexto(b: number | null) {
  if (!b) return '';
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}

function icone(nome: string) {
  const ext = nome.split('.').pop()?.toLowerCase() ?? '';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'heic'].includes(ext)) return '🖼️';
  if (['stl', '3mf', 'obj', 'step', 'stp', 'scad'].includes(ext)) return '🧊';
  if (ext === 'pdf') return '📕';
  if (['zip', 'rar', '7z'].includes(ext)) return '🗜️';
  if (['mp4', 'mov'].includes(ext)) return '🎬';
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return '📊';
  return '📄';
}

const c = {
  card: { padding: 24, background: '#1e293b', borderRadius: 16, border: '1px solid #334155', marginBottom: 20 } as const,
  input: { width: '100%', background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: '10px 12px', color: '#f1f5f9', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' } as const,
  btn: { padding: '10px 18px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' } as const,
  ghost: { padding: '6px 12px', background: 'transparent', color: '#94a3b8', border: '1px solid #334155', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none' } as const,
};

export default function ParceiroFicheiros({ modo }: { modo: 'parceiro' | 'admin' }) {
  const [parceiros, setParceiros] = useState<ParceiroOpcao[]>([]);
  const [ficheiros, setFicheiros] = useState<Ficheiro[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [aCarregar, setACarregar] = useState(true);
  const [erro, setErro] = useState('');
  const [aEnviar, setAEnviar] = useState<string | null>(null);
  const [descricao, setDescricao] = useState('');
  const [destino, setDestino] = useState<string>(''); // admin: '' = todos os parceiros
  const [filtro, setFiltro] = useState<string>('');   // admin: '' = tudo
  const [arrastar, setArrastar] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    setACarregar(true);
    const qs = modo === 'admin' && filtro ? `?parceiro_id=${filtro}` : '';
    const res = await fetch(`/api/parceiros/ficheiros${qs}`);
    const json = await res.json().catch(() => ({}));
    if (res.ok) { setFicheiros(json.ficheiros); setUserId(json.userId); setParceiros(json.parceiros ?? []); setErro(''); }
    else setErro(json.error || 'Não foi possível carregar os ficheiros.');
    setACarregar(false);
  }, [modo, filtro]);

  useEffect(() => { carregar(); }, [carregar]);

  async function chamar(body: Record<string, unknown>) {
    const res = await fetch('/api/parceiros/ficheiros', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Erro no envio.');
    return json;
  }

  async function enviar(lista: FileList | File[] | null) {
    if (!lista || !lista.length) return;
    setErro('');
    const parceiro_id = modo === 'admin' ? (destino || null) : undefined;
    for (const file of Array.from(lista)) {
      if (file.size > MAX_MB * 1048576) { setErro(`"${file.name}" tem mais de ${MAX_MB} MB.`); continue; }
      setAEnviar(file.name);
      try {
        const base = { nome: file.name, tamanho: file.size, parceiro_id };
        const prep = await chamar({ ...base, acao: 'preparar' });
        const { error } = await supabase.storage.from(prep.bucket)
          .uploadToSignedUrl(prep.path, prep.token, file, { contentType: file.type || 'application/octet-stream' });
        if (error) throw new Error(`Falhou o envio de "${file.name}": ${error.message}`);
        const { ficheiro } = await chamar({ ...base, acao: 'confirmar', path: prep.path, tipo_mime: file.type, descricao });
        setFicheiros(prev => [ficheiro, ...prev]);
      } catch (e: any) {
        setErro(e.message);
      }
    }
    setAEnviar(null);
    setDescricao('');
    if (inputRef.current) inputRef.current.value = '';
  }

  async function apagar(f: Ficheiro) {
    if (!confirm(`Apagar "${f.nome}"?`)) return;
    const res = await fetch(`/api/parceiros/ficheiros?id=${f.id}`, { method: 'DELETE' });
    const json = await res.json().catch(() => ({}));
    if (res.ok) setFicheiros(prev => prev.filter(x => x.id !== f.id));
    else alert(json.error || 'Não foi possível apagar.');
  }

  const emailDe = (id: string | null) => parceiros.find(p => p.id === id)?.email ?? 'parceiro';
  const enviados = ficheiros.filter(f => f.origem === 'parceiro');
  const daPp3d = ficheiros.filter(f => f.origem === 'admin');

  function Lista({ itens, vazio }: { itens: Ficheiro[]; vazio: string }) {
    if (!itens.length) return <p style={{ color: '#64748b', fontSize: 14, margin: 0 }}>{vazio}</p>;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {itens.map(f => (
          <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: '#0f172a', borderRadius: 10, border: '1px solid #1e293b' }}>
            <span style={{ fontSize: 22 }}>{icone(f.nome)}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.nome}</div>
              <div style={{ fontSize: 12, color: '#8a96aa' }}>
                {new Date(f.created_at).toLocaleDateString('pt-PT')} · {tamanhoTexto(f.tamanho)}
                {modo === 'admin' && (f.origem === 'parceiro'
                  ? ` · de ${emailDe(f.parceiro_id)}`
                  : ` · para ${f.parceiro_id ? emailDe(f.parceiro_id) : 'todos os parceiros'}`)}
              </div>
              {f.descricao && <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 4 }}>{f.descricao}</div>}
            </div>
            <a href={`/api/parceiros/ficheiros/download?id=${f.id}`} style={c.ghost}>⬇ Descarregar</a>
            {(modo === 'admin' || f.enviado_por === userId) && (
              <button onClick={() => apagar(f)} style={{ ...c.ghost, color: '#f87171', borderColor: '#451a1a' }}>Apagar</button>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      {/* Envio */}
      <div style={c.card}>
        <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>
          {modo === 'admin' ? '📤 Enviar ficheiros para parceiros' : '📤 Enviar ficheiros à pp3d'}
        </h3>
        <p style={{ margin: '0 0 16px', color: '#94a3b8', fontSize: 13 }}>
          {modo === 'admin'
            ? 'Catálogos, tabelas de preços, fotos de produto, material de montra… Escolhe um parceiro ou envia para todos.'
            : 'Logótipos, imagens, PDFs, modelos 3D ou outros ficheiros para as tuas encomendas e propostas. Máx. 50 MB por ficheiro.'}
        </p>

        {modo === 'admin' && (
          <div style={{ marginBottom: 12 }}>
            <select value={destino} onChange={e => setDestino(e.target.value)} style={c.input}>
              <option value="">Todos os parceiros</option>
              {parceiros.map(p => <option key={p.id} value={p.id}>{p.email}</option>)}
            </select>
          </div>
        )}

        <input value={descricao} onChange={e => setDescricao(e.target.value)} maxLength={500}
          placeholder="Nota (opcional) — ex.: logótipo para as etiquetas da loja" style={{ ...c.input, marginBottom: 12 }} />

        <div
          onDragOver={e => { e.preventDefault(); setArrastar(true); }}
          onDragLeave={() => setArrastar(false)}
          onDrop={e => { e.preventDefault(); setArrastar(false); enviar(e.dataTransfer.files); }}
          onClick={() => !aEnviar && inputRef.current?.click()}
          style={{ padding: 28, textAlign: 'center', borderRadius: 12, cursor: aEnviar ? 'wait' : 'pointer',
            border: `2px dashed ${arrastar ? '#3b82f6' : '#334155'}`, background: arrastar ? 'rgba(59,130,246,0.08)' : '#0f172a',
            color: '#94a3b8', fontSize: 14 }}>
          {aEnviar ? `A enviar "${aEnviar}"…` : 'Arrasta ficheiros para aqui ou clica para escolher'}
        </div>
        <input ref={inputRef} type="file" multiple accept={ACEITES} hidden onChange={e => enviar(e.target.files)} />
        {erro && <p style={{ color: '#f87171', fontSize: 13, margin: '12px 0 0' }}>{erro}</p>}
      </div>

      {modo === 'admin' && (
        <div style={{ marginBottom: 16, maxWidth: 360 }}>
          <select value={filtro} onChange={e => setFiltro(e.target.value)} style={c.input}>
            <option value="">Ver ficheiros de todos os parceiros</option>
            <option value="todos">Só os enviados a todos</option>
            {parceiros.map(p => <option key={p.id} value={p.id}>{p.email}</option>)}
          </select>
        </div>
      )}

      {aCarregar ? <p style={{ color: '#8a96aa' }}>A carregar…</p> : (
        <>
          <div style={c.card}>
            <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>{modo === 'admin' ? '📥 Recebidos dos parceiros' : '📁 Enviados por ti'}</h3>
            <Lista itens={enviados} vazio="Ainda não há ficheiros." />
          </div>
          <div style={c.card}>
            <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>{modo === 'admin' ? '📁 Enviados pela pp3d' : '📥 Da pp3d para ti'}</h3>
            <Lista itens={daPp3d} vazio={modo === 'admin' ? 'Ainda não enviaste ficheiros.' : 'A pp3d ainda não partilhou ficheiros contigo.'} />
          </div>
        </>
      )}
    </div>
  );
}
