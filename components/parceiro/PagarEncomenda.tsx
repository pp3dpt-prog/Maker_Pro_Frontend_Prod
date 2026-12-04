'use client';
// Pagar uma encomenda de parceiro: MB WAY (confirmação na app, verificada aqui automaticamente),
// referência Multibanco (confirmada automaticamente quando chega) ou cartão (Stripe).
import { useEffect, useRef, useState } from 'react';
import { eur } from '@/lib/loja';

type Metodo = 'mbway' | 'multibanco' | 'cartao';
type Ref = { entidade: string; referencia: string; valor_cents: number; expira_em: string | null };

const c = {
  box: { padding: 18, background: '#0f172a', borderRadius: 14, border: '1px solid #1d4ed8' } as const,
  input: { width: '100%', background: '#020617', border: '1px solid #334155', borderRadius: 8, padding: '10px 12px', color: '#f1f5f9', fontSize: 15, fontFamily: 'inherit', boxSizing: 'border-box' } as const,
  btn: { padding: '11px 18px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' } as const,
  ghost: { padding: '9px 12px', background: 'transparent', color: '#94a3b8', border: '1px solid #334155', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' } as const,
};

const formatarRef = (r: string) => r.replace(/\s/g, '').replace(/(\d{3})(?=\d)/g, '$1 ');

export default function PagarEncomenda({ encomendaId, numero, totalCents, telefone = '', onPago, onFechar }: {
  encomendaId: string; numero: number; totalCents: number; telefone?: string; onPago?: () => void; onFechar?: () => void;
}) {
  const [metodo, setMetodo] = useState<Metodo>('mbway');
  const [tel, setTel] = useState(telefone.replace(/\D/g, '').replace(/^351/, ''));
  const [aEnviar, setAEnviar] = useState(false);
  const [erro, setErro] = useState('');
  const [mbway, setMbway] = useState<{ id: string; expira: number } | null>(null);
  const [estadoMbway, setEstadoMbway] = useState<'pendente' | 'pago' | 'falhado' | 'expirado'>('pendente');
  const [segundos, setSegundos] = useState(0);
  const [ref, setRef] = useState<Ref | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Enquanto o parceiro confirma na app, pergunta o estado a cada 4 s
  useEffect(() => {
    if (!mbway || estadoMbway !== 'pendente') return;
    let ativo = true;
    const tick = setInterval(() => setSegundos(Math.max(0, Math.round((mbway.expira - Date.now()) / 1000))), 1000);
    const poll = setInterval(async () => {
      const res = await fetch(`/api/parceiros/pagamentos?id=${mbway.id}`);
      const json = await res.json().catch(() => ({}));
      if (!ativo || !res.ok) return;
      if (json.estado && json.estado !== 'pendente') {
        setEstadoMbway(json.estado);
        if (json.estado === 'pago') onPago?.();
      }
    }, 4000);
    timer.current = poll;
    return () => { ativo = false; clearInterval(tick); clearInterval(poll); };
  }, [mbway, estadoMbway, onPago]);

  async function pagar() {
    setErro(''); setAEnviar(true);
    try {
      const res = await fetch('/api/parceiros/pagamentos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encomenda_id: encomendaId, metodo, telefone: tel }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Não foi possível iniciar o pagamento.');
      if (json.metodo === 'cartao' && json.url) { window.location.href = json.url; return; }
      if (json.metodo === 'mbway') {
        const expira = json.expira_em ? new Date(json.expira_em).getTime() : Date.now() + 4 * 60_000;
        setEstadoMbway('pendente'); setSegundos(Math.round((expira - Date.now()) / 1000));
        setMbway({ id: json.pagamento_id, expira });
      }
      if (json.metodo === 'multibanco') setRef(json);
    } catch (e: any) { setErro(e.message); }
    setAEnviar(false);
  }

  // ── MB WAY a aguardar / resultado ──
  if (mbway) {
    if (estadoMbway === 'pago') return (
      <div style={{ ...c.box, borderColor: '#15803d' }}>
        <p style={{ margin: 0, color: '#4ade80', fontWeight: 700, fontSize: 16 }}>✅ Pagamento recebido — encomenda nº {numero}</p>
        <p style={{ margin: '6px 0 0', color: '#94a3b8', fontSize: 13 }}>Obrigado! Já podes acompanhar a encomenda em &quot;As minhas encomendas&quot;.</p>
      </div>
    );
    if (estadoMbway !== 'pendente') return (
      <div style={{ ...c.box, borderColor: '#b91c1c' }}>
        <p style={{ margin: 0, color: '#f87171', fontWeight: 700 }}>{estadoMbway === 'expirado' ? 'O pedido MB WAY expirou.' : 'O pagamento MB WAY foi recusado.'}</p>
        <button onClick={() => { setMbway(null); setEstadoMbway('pendente'); }} style={{ ...c.btn, marginTop: 10 }}>Tentar de novo</button>
      </div>
    );
    return (
      <div style={c.box}>
        <p style={{ margin: 0, fontWeight: 700, fontSize: 16 }}>📱 Confirma o pagamento na app MB WAY</p>
        <p style={{ margin: '6px 0 0', color: '#94a3b8', fontSize: 14 }}>
          Enviámos um pedido de {eur(totalCents)} para o {tel.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')}. Esta página atualiza sozinha.
        </p>
        <p style={{ margin: '10px 0 0', fontSize: 22, fontWeight: 800, color: '#60a5fa' }}>
          {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, '0')}
        </p>
        {segundos === 0 && <p style={{ margin: '6px 0 0', color: '#fbbf24', fontSize: 13 }}>Ainda a verificar… se já confirmaste, aguarda uns segundos.</p>}
      </div>
    );
  }

  // ── Referência Multibanco ──
  if (ref) return (
    <div style={c.box}>
      <p style={{ margin: '0 0 12px', fontWeight: 700, fontSize: 16 }}>🏧 Paga por referência Multibanco</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', fontSize: 16 }}>
        <span style={{ color: '#8a96aa' }}>Entidade</span><strong>{ref.entidade}</strong>
        <span style={{ color: '#8a96aa' }}>Referência</span><strong style={{ letterSpacing: 1 }}>{formatarRef(ref.referencia)}</strong>
        <span style={{ color: '#8a96aa' }}>Valor</span><strong>{eur(ref.valor_cents)}</strong>
        {ref.expira_em && <><span style={{ color: '#8a96aa' }}>Válida até</span><strong>{new Date(ref.expira_em).toLocaleDateString('pt-PT')}</strong></>}
      </div>
      <p style={{ margin: '12px 0 0', color: '#94a3b8', fontSize: 13 }}>
        Paga no homebanking, na app do banco ou num multibanco. A confirmação é automática e recebes um aviso quando chegar
        (pode demorar até um dia útil). A referência fica guardada nesta encomenda.
      </p>
      {onFechar && <button onClick={onFechar} style={{ ...c.ghost, marginTop: 12 }}>Fechar</button>}
    </div>
  );

  // ── Escolha do método ──
  const opcoes: { id: Metodo; label: string; sub: string }[] = [
    { id: 'mbway', label: '📱 MB WAY', sub: 'Confirmação imediata' },
    { id: 'multibanco', label: '🏧 Referência MB', sub: 'Homebanking / ATM' },
    { id: 'cartao', label: '💳 Cartão', sub: 'Visa, Mastercard' },
  ];
  return (
    <div style={c.box}>
      <p style={{ margin: '0 0 12px', fontWeight: 700 }}>Pagar a encomenda nº {numero} — {eur(totalCents)}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
        {opcoes.map(o => (
          <button key={o.id} onClick={() => setMetodo(o.id)}
            style={{ ...c.ghost, padding: 10, textAlign: 'left', background: metodo === o.id ? 'rgba(37,99,235,0.2)' : 'transparent', borderColor: metodo === o.id ? '#2563eb' : '#334155', color: '#f1f5f9' }}>
            <div>{o.label}</div><div style={{ fontSize: 11, color: '#8a96aa', fontWeight: 500 }}>{o.sub}</div>
          </button>
        ))}
      </div>
      {metodo === 'mbway' && (
        <input value={tel} onChange={e => setTel(e.target.value)} inputMode="tel" placeholder="Telemóvel MB WAY (9 dígitos)" style={{ ...c.input, marginBottom: 12 }} />
      )}
      {erro && <p style={{ color: '#f87171', fontSize: 13, margin: '0 0 10px' }}>{erro}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={pagar} disabled={aEnviar} style={{ ...c.btn, flex: 1, opacity: aEnviar ? 0.6 : 1 }}>
          {aEnviar ? 'A preparar…' : metodo === 'mbway' ? 'Enviar pedido MB WAY' : metodo === 'multibanco' ? 'Gerar referência' : 'Pagar com cartão'}
        </button>
        {onFechar && <button onClick={onFechar} style={c.ghost}>Mais tarde</button>}
      </div>
    </div>
  );
}
