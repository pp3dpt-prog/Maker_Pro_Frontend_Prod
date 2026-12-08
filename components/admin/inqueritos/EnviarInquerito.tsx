'use client';
// Caixa na página do pedido (admin): enviar o inquérito de feedback por email ou WhatsApp
// e ver se já foi enviado/respondido.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

interface Inq {
  id: string; canal_envio: string | null; enviado_em: string | null; respondido_em: string | null;
  link: string; whatsapp: string; motivos: string[]; avaliacao: number | null;
}

const btn = (cor: string): React.CSSProperties => ({
  flex: 1, padding: '9px 10px', borderRadius: 8, border: `1px solid ${cor}`, background: 'transparent',
  color: cor, fontSize: 13, fontWeight: 600, cursor: 'pointer',
});

export default function EnviarInquerito({ pedidoId, temEmail, temTelefone }: { pedidoId: string; temEmail: boolean; temTelefone: boolean }) {
  const [itens, setItens] = useState<Inq[]>([]);
  const [msg, setMsg] = useState('');
  const [aEnviar, setAEnviar] = useState(false);

  const carregar = useCallback(async () => {
    const r = await fetch(`/api/admin/inqueritos?pedido_id=${pedidoId}`);
    const j = await r.json().catch(() => ({}));
    setItens(j.itens ?? []);
  }, [pedidoId]);
  useEffect(() => { carregar(); }, [carregar]);

  async function criar(canal: 'email' | 'whatsapp' | 'link') {
    setMsg(''); setAEnviar(true);
    // Abrir a janela já no clique, para o browser não a bloquear depois do await.
    const janela = canal === 'whatsapp' ? window.open('about:blank', '_blank') : null;
    const r = await fetch('/api/admin/inqueritos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pedido_id: pedidoId, canal }),
    });
    const j = await r.json().catch(() => ({}));
    setAEnviar(false);
    if (!r.ok) { janela?.close(); setMsg('❌ ' + (j.error ?? 'Erro.')); return; }
    if (canal === 'email') setMsg(j.erroEnvio ? `❌ Criado, mas o email falhou: ${j.erroEnvio}` : '✅ Inquérito enviado por email.');
    if (canal === 'whatsapp') { if (janela) janela.location.href = j.whatsapp; else window.location.href = j.whatsapp; setMsg('✅ WhatsApp aberto com a mensagem pronta — é só carregar em enviar.'); }
    if (canal === 'link') { await navigator.clipboard.writeText(j.link).catch(() => {}); setMsg('📋 Link copiado.'); }
    carregar();
  }

  return (
    <div>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: '#8a96aa', lineHeight: 1.5 }}>
        Para quem recusou, não respondeu ou desapareceu: perguntas rápidas sobre o porquê e o preço.
      </p>
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" style={btn('#93c5fd')} disabled={aEnviar || !temEmail} onClick={() => criar('email')} title={temEmail ? '' : 'Sem email'}>✉️ Email</button>
        <button type="button" style={btn('#86efac')} disabled={aEnviar} onClick={() => criar('whatsapp')} title={temTelefone ? '' : 'Sem telefone: escolhe o contacto no WhatsApp'}>💬 WhatsApp</button>
        <button type="button" style={btn('#cbd5e1')} disabled={aEnviar} onClick={() => criar('link')}>🔗 Link</button>
      </div>
      {msg && <p style={{ margin: '10px 0 0', fontSize: 13, color: '#cbd5e1' }}>{msg}</p>}
      {itens.length > 0 && (
        <div style={{ marginTop: 14, display: 'grid', gap: 6 }}>
          {itens.map(i => (
            <div key={i.id} style={{ fontSize: 12, color: '#8a96aa', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span>
                {i.canal_envio === 'email' ? '✉️' : i.canal_envio === 'whatsapp' ? '💬' : '🔗'}{' '}
                {i.enviado_em ? new Date(i.enviado_em).toLocaleDateString('pt-PT') : 'criado'}
              </span>
              <span style={{ color: i.respondido_em ? '#86efac' : '#fbbf24' }}>
                {i.respondido_em ? `Respondido${i.avaliacao ? ' · ' + '★'.repeat(i.avaliacao) : ''}` : 'Sem resposta'}
              </span>
            </div>
          ))}
          <Link href="/admin/inqueritos" style={{ fontSize: 12, color: '#93c5fd', marginTop: 4 }}>Ver respostas →</Link>
        </div>
      )}
    </div>
  );
}
