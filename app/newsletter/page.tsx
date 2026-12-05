import type { Metadata } from 'next';
import FormNewsletter from '@/components/newsletter/FormNewsletter';
import { OFERTA } from '@/lib/newsletter';

export const metadata: Metadata = {
  title: 'Newsletter para makers — PP3D.pt',
  description: 'Newsletter semanal da PP3D para makers: modelos paramétricos novos, filamentos, notícias de impressão 3D e dicas de manutenção de impressoras.',
  alternates: { canonical: 'https://pp3d.pt/newsletter' },
};

export default async function NewsletterPage({ searchParams }: { searchParams: Promise<{ confirmado?: string; erro?: string; codigo?: string }> }) {
  const sp = await searchParams;
  return (
    <main style={{ minHeight: '70vh', background: '#080c10', color: '#f1f5f9', fontFamily: 'Inter, Arial, sans-serif', padding: '64px 24px' }}>
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        {sp.confirmado && (
          <div style={{ background: '#14532d', border: '1px solid #166534', borderRadius: 12, padding: '14px 18px', marginBottom: 28, color: '#bbf7d0', fontSize: 15 }}>
            ✓ Subscrição confirmada! Também te enviámos isto por email.
            {sp.codigo && /^PRO-[A-Z0-9]{8}$/.test(sp.codigo) && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 13, color: '#bbf7d0' }}>O teu código para {OFERTA.nome}:</div>
                <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: '0.08em', color: '#fff', margin: '4px 0 12px' }}>{sp.codigo}</div>
                <a href={`/dashboard?codigo=${sp.codigo}`} style={{ display: 'inline-block', background: '#2563eb', color: '#fff', padding: '10px 20px', borderRadius: 10, fontWeight: 700, textDecoration: 'none' }}>Ativar o meu mês Pro</a>
                <div style={{ fontSize: 12, color: '#bbf7d0', marginTop: 8 }}>Cria a conta grátis (ou inicia sessão) e cola o código no Dashboard, em “Tens um código?”.</div>
              </div>
            )}
          </div>
        )}
        {sp.erro && (
          <div style={{ background: '#7f1d1d', border: '1px solid #991b1b', borderRadius: 12, padding: '14px 18px', marginBottom: 28, color: '#fecaca', fontSize: 15 }}>
            Este link de confirmação já não é válido. Volta a subscrever abaixo.
          </div>
        )}
        <p style={{ color: '#60a5fa', fontSize: 12, fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase', margin: 0 }}>Newsletter Makers</p>
        <h1 style={{ fontSize: 34, fontWeight: 900, letterSpacing: '-0.5px', margin: '8px 0 14px' }}>Uma vez por semana, tudo o que interessa a quem imprime em 3D</h1>
        <ul style={{ color: '#94a3b8', fontSize: 16, lineHeight: 1.9, paddingLeft: 20, margin: '0 0 28px' }}>
          <li>Modelos paramétricos novos na área de makers</li>
          <li>Novidades da loja e filamentos</li>
          <li>Notícias e assuntos interessantes de impressão 3D</li>
          <li>Dicas de manutenção para a tua impressora</li>
        </ul>
        <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap', background: '#0f172a', border: '1px solid #1e3a5f', borderRadius: 14, padding: 16, marginBottom: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={OFERTA.imagem} alt={OFERTA.nome} width={180} height={180} style={{ borderRadius: 10, objectFit: 'cover' }} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ color: '#fbbf24', fontSize: 12, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase' }}>🎁 Oferta de boas-vindas</div>
            <div style={{ fontSize: 18, fontWeight: 800, margin: '4px 0 6px' }}>{OFERTA.nome} grátis <span style={{ color: '#94a3b8', fontWeight: 600, fontSize: 14 }}>(valor {OFERTA.valor})</span></div>
            <ul style={{ color: '#94a3b8', fontSize: 14, lineHeight: 1.7, margin: 0, paddingLeft: 18 }}>
              {OFERTA.vantagens.map(v => <li key={v}>{v}</li>)}
            </ul>
            <div style={{ color: '#64748b', fontSize: 12, marginTop: 6 }}>Recebes o código assim que confirmares o email. Uma oferta por pessoa.</div>
          </div>
        </div>
        <FormNewsletter />
      </div>
    </main>
  );
}
