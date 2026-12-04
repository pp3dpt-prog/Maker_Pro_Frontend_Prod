'use client';
// Admin: ficheiros partilhados com os Parceiros/Revendedores (enviar e receber).
import Link from 'next/link';
import ParceiroFicheiros from '@/components/ParceiroFicheiros';
import { s } from '../../_ui';

export default function AdminParceirosFicheirosPage() {
  return (
    <div style={s.page}>
      <div style={{ ...s.wrap, maxWidth: 900 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28, gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 style={s.h1}>📁 Ficheiros de Parceiros</h1>
            <p style={{ ...s.sub, margin: 0 }}>
              Recebe ficheiros dos revendedores e envia-lhes catálogos, preços ou fotos. Os parceiros são as contas com o tipo
              &quot;Parceiro / Revendedor&quot; em Utilizadores.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/admin/loja/parceiros" style={s.btnGhost}>← Parceiros</Link>
            <Link href="/admin/utilizadores" style={s.btnGhost}>Utilizadores</Link>
          </div>
        </div>
        <ParceiroFicheiros modo="admin" />
      </div>
    </div>
  );
}
