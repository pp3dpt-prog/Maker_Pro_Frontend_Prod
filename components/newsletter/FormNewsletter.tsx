'use client';
// Formulário de subscrição da newsletter de makers (double opt-in). compacto = versão do rodapé.
import { useState } from 'react';
import Link from 'next/link';

export default function FormNewsletter({ compacto = false }: { compacto?: boolean }) {
  const [email, setEmail] = useState('');
  const [nome, setNome] = useState('');
  const [aceito, setAceito] = useState(false);
  const [website, setWebsite] = useState('');
  const [estado, setEstado] = useState<'idle' | 'a_enviar' | 'ok' | 'erro'>('idle');
  const [msg, setMsg] = useState('');

  async function subscrever(e: React.FormEvent) {
    e.preventDefault();
    if (!aceito) { setEstado('erro'); setMsg('Marca a caixa para aceitar receber a newsletter.'); return; }
    setEstado('a_enviar'); setMsg('');
    const r = await fetch('/api/newsletter/subscrever', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, nome, consentimento: true, website }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setEstado('erro'); setMsg(j.error || 'Não foi possível subscrever.'); return; }
    setEstado('ok');
    setMsg(j.jaAtivo ? 'Já estás inscrito. Obrigado! 🙌' : 'Quase! Enviámos-te um email — clica no link para confirmar e recebes o código do mês Pro grátis.');
  }

  const input: React.CSSProperties = {
    flex: 1, minWidth: 0, background: '#0f172a', border: '1px solid #1e293b', borderRadius: 10,
    padding: compacto ? '9px 12px' : '12px 14px', color: '#f1f5f9', fontSize: 14, outline: 'none', fontFamily: 'inherit',
  };

  if (estado === 'ok') return <p style={{ color: '#86efac', fontSize: 14, margin: 0 }}>{msg}</p>;

  return (
    <form onSubmit={subscrever} style={{ maxWidth: compacto ? 420 : 520 }}>
      {!compacto && <input value={nome} onChange={e => setNome(e.target.value)} placeholder="O teu nome (opcional)" style={{ ...input, width: '100%', boxSizing: 'border-box', marginBottom: 10 }} />}
      <input value={website} onChange={e => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true"
        style={{ position: 'absolute', left: -9999, width: 1, height: 1, opacity: 0 }} />
      <div style={{ display: 'flex', gap: 8 }}>
        <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="o.teu@email.com" style={input} aria-label="Email" />
        <button type="submit" disabled={estado === 'a_enviar'}
          style={{ padding: compacto ? '9px 16px' : '12px 20px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: 'pointer', whiteSpace: 'nowrap' }}>
          {estado === 'a_enviar' ? '…' : 'Subscrever'}
        </button>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10, fontSize: 12, color: '#94a3b8', lineHeight: 1.5, cursor: 'pointer' }}>
        <input type="checkbox" checked={aceito} onChange={e => setAceito(e.target.checked)} style={{ marginTop: 2 }} />
        <span>Quero receber a newsletter semanal da PP3D para makers. Posso cancelar a qualquer momento. Ver a <Link href="/privacy" style={{ color: '#93c5fd' }}>Política de Privacidade</Link>.</span>
      </label>
      {estado === 'erro' && <p style={{ color: '#f87171', fontSize: 13, margin: '8px 0 0' }}>{msg}</p>}
    </form>
  );
}
