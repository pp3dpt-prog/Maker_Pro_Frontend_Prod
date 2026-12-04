'use client';
// Cancelar a subscrição: pede confirmação com um botão (os links dos emails não cancelam sozinhos,
// para que os antivírus que abrem links não cancelem por engano).
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';

function Cancelar() {
  const sp = useSearchParams();
  const e = sp.get('e') ?? '', t = sp.get('t') ?? '';
  const [estado, setEstado] = useState<'idle' | 'a_enviar' | 'ok' | 'erro'>('idle');
  async function cancelar() {
    setEstado('a_enviar');
    const r = await fetch(`/api/newsletter/cancelar?e=${encodeURIComponent(e)}&t=${encodeURIComponent(t)}`, { method: 'POST' });
    setEstado(r.ok ? 'ok' : 'erro');
  }
  return (
    <main style={{ minHeight: '60vh', background: '#080c10', color: '#f1f5f9', fontFamily: 'Inter, Arial, sans-serif', padding: '72px 24px' }}>
      <div style={{ maxWidth: 520, margin: '0 auto', textAlign: 'center' }}>
        <h1 style={{ fontSize: 26, fontWeight: 900, margin: '0 0 12px' }}>Cancelar a newsletter</h1>
        {estado === 'ok' ? (
          <p style={{ color: '#86efac', fontSize: 16 }}>Feito. Não vais receber mais a newsletter de makers em {e}.</p>
        ) : !e || !t ? (
          <p style={{ color: '#f87171' }}>Link inválido. Usa o link que está no fim da newsletter.</p>
        ) : (
          <>
            <p style={{ color: '#94a3b8', fontSize: 15, lineHeight: 1.6 }}>Deixar de receber a newsletter da PP3D para makers em <strong style={{ color: '#f1f5f9' }}>{e}</strong>?</p>
            <button onClick={cancelar} disabled={estado === 'a_enviar'}
              style={{ marginTop: 16, padding: '12px 24px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>
              {estado === 'a_enviar' ? 'A cancelar…' : 'Cancelar subscrição'}
            </button>
            {estado === 'erro' && <p style={{ color: '#f87171', marginTop: 12 }}>Não foi possível cancelar. Tenta outra vez ou responde ao email da newsletter.</p>}
          </>
        )}
      </div>
    </main>
  );
}

export default function Page() {
  return <Suspense fallback={null}><Cancelar /></Suspense>;
}
