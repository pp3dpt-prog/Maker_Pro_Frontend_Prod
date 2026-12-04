import type { Metadata } from 'next';
import FormNewsletter from '@/components/newsletter/FormNewsletter';

export const metadata: Metadata = {
  title: 'Newsletter para makers — PP3D.pt',
  description: 'Newsletter semanal da PP3D para makers: modelos paramétricos novos, filamentos, notícias de impressão 3D e dicas de manutenção de impressoras.',
  alternates: { canonical: 'https://pp3d.pt/newsletter' },
};

export default async function NewsletterPage({ searchParams }: { searchParams: Promise<{ confirmado?: string; erro?: string }> }) {
  const sp = await searchParams;
  return (
    <main style={{ minHeight: '70vh', background: '#080c10', color: '#f1f5f9', fontFamily: 'Inter, Arial, sans-serif', padding: '64px 24px' }}>
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        {sp.confirmado && (
          <div style={{ background: '#14532d', border: '1px solid #166534', borderRadius: 12, padding: '14px 18px', marginBottom: 28, color: '#bbf7d0', fontSize: 15 }}>
            ✓ Subscrição confirmada! A próxima newsletter chega à tua caixa de correio.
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
        <FormNewsletter />
      </div>
    </main>
  );
}
