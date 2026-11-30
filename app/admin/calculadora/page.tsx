'use client';

// Calculadora de custos (versão admin): mesmos cálculos que /makers/calculadora,
// com os perfis do admin (filamentos por tipo e preço, impressoras, custos gerais).
import Link from 'next/link';
import { s } from '../loja/_ui';
import CalculadoraCustos from '@/components/calculadora/CalculadoraCustos';

export default function CalculadoraAdminPage() {
  return (
    <main style={s.page}>
      <div style={{ maxWidth: 1240, margin: '0 auto' }}>
        <Link href="/admin" style={{ ...s.btnGhost, marginBottom: 20 }}>← Admin</Link>
        <h1 style={s.h1}>Calculadora de custos</h1>
        <p style={s.sub}>Para orçamentos e preços da loja. Os makers usam a mesma calculadora em /makers/calculadora, com os perfis deles.</p>
        <CalculadoraCustos modo="admin" />
      </div>
    </main>
  );
}
