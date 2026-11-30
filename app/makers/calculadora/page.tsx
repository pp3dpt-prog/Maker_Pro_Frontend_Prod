import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getViewer } from '@/lib/loja-server';
import CalculadoraCustos from '@/components/calculadora/CalculadoraCustos';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Calculadora de custos — Área de Makers',
  robots: { index: false, follow: false },
};

export default async function CalculadoraMakersPage() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect('/login?redirect=/makers/calculadora');

  // Só utilizadores do tipo 'maker' (não 'ambos') e admin.
  if (viewer.tipo !== 'maker' && !viewer.isAdmin) {
    return (
      <main style={{ background: '#080c10', minHeight: '100vh' }}>
        <div style={{ maxWidth: 640, margin: '0 auto', padding: '80px 32px', textAlign: 'center' }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#34d399', marginBottom: 14 }}>Exclusivo makers</p>
          <h1 style={{ fontSize: 'clamp(26px,4vw,38px)', fontWeight: 900, color: '#f1f5f9', margin: '0 0 14px' }}>A calculadora de custos é para makers</h1>
          <p style={{ fontSize: 16, color: '#8a96aa', lineHeight: 1.7, margin: '0 0 28px' }}>
            Se tens impressora 3D, muda o tipo da tua conta para <strong style={{ color: '#cbd5e1' }}>maker</strong> e passas a ter acesso à calculadora, aos filamentos e aos designs para descarregar.
          </p>
          <Link href="/bem-vindo" style={{ padding: '14px 28px', background: '#2563eb', color: '#fff', borderRadius: 12, fontSize: 15, fontWeight: 700, textDecoration: 'none' }}>Sou maker</Link>
        </div>
      </main>
    );
  }

  return (
    <main style={{ background: '#080c10', minHeight: '100vh', color: '#f1f5f9', fontFamily: 'Inter, Arial, sans-serif' }}>
      <div style={{ maxWidth: 1240, margin: '0 auto', padding: '40px clamp(16px,4vw,32px) 60px' }}>
        <Link href="/makers" style={{ color: '#60a5fa', fontSize: 13, textDecoration: 'none' }}>← Área de makers</Link>
        <h1 style={{ fontSize: 'clamp(26px,3.4vw,38px)', fontWeight: 900, margin: '10px 0 6px', letterSpacing: '-0.02em' }}>Calculadora de custos de impressão 3D</h1>
        <p style={{ color: '#8a96aa', fontSize: 15, margin: '0 0 28px', maxWidth: 720 }}>
          O custo real de cada peça — filamento, energia, máquina, falhas, mão de obra e extras — e o preço a cobrar. Guarda as tuas impressoras, filamentos e custos como perfis para não teres de os escrever outra vez.
        </p>
        <CalculadoraCustos modo="maker" />
      </div>
    </main>
  );
}
