'use client';
import { useState } from 'react';

type Resultado = { uso: string; from: string; replyTo: string; env: string; dominioProprio: boolean; ok: boolean; erro: string | null };

export default function TesteEmail() {
  const [aTestar, setATestar] = useState(false);
  const [res, setRes] = useState<{ para: string; resultados: Resultado[] } | null>(null);
  const [erro, setErro] = useState('');
  async function testar() {
    setATestar(true); setErro(''); setRes(null);
    const r = await fetch('/api/admin/email-teste', { method: 'POST' });
    const j = await r.json().catch(() => ({}));
    setATestar(false);
    if (!r.ok) setErro(j.error || 'Erro no teste.'); else setRes(j);
  }
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" onClick={testar} disabled={aTestar}
        style={{ padding: '9px 16px', background: 'transparent', color: '#93c5fd', border: '1px solid #1e3a5f', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
        {aTestar ? 'A testar…' : '✉️ Testar email'}
      </button>
      {(res || erro) && (
        <div style={{ position: 'absolute', right: 0, top: 44, zIndex: 50, width: 420, background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12, padding: 16, fontSize: 13, boxShadow: '0 12px 30px rgba(0,0,0,.5)' }}>
          {erro && <p style={{ color: '#f87171', margin: 0 }}>{erro}</p>}
          {res && <>
            <p style={{ margin: '0 0 10px', color: '#cbd5e1' }}>Emails de teste enviados para <strong>{res.para}</strong>:</p>
            {res.resultados.map(r => (
              <div key={r.uso} style={{ marginBottom: 10 }}>
                <div style={{ color: r.ok ? '#86efac' : '#f87171', fontWeight: 700 }}>{r.ok ? '✓' : '✗'} {r.uso}</div>
                <div style={{ color: '#94a3b8' }}>{r.from} <span style={{ color: '#64748b' }}>· {r.env}</span></div>
                <div style={{ color: '#64748b' }}>Respostas → {r.replyTo}</div>
                {!r.dominioProprio && <div style={{ color: '#fbbf24' }}>⚠️ Usa resend.dev — só entrega ao email da conta Resend, não aos clientes.</div>}
                {r.erro && <div style={{ color: '#f87171' }}>{r.erro}</div>}
              </div>
            ))}
          </>}
          <button type="button" onClick={() => { setRes(null); setErro(''); }} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 0, fontSize: 12 }}>Fechar</button>
        </div>
      )}
    </div>
  );
}
