'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabaseClient';
import Link from 'next/link';
import CreateCouponForm from '@/components/admin/CreateCouponForm';
import ThumbnailsTab from '@/components/admin/ThumbnailsTab';
import LogsTab from '@/components/admin/LogsTab';
import Carteira from '@/components/admin/carteira/Carteira';
import type { CSSProperties, ReactNode } from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Cupom { id: number; codigo: string; desconto_percent: number; usos_atuais: number; max_usos: number; ativo: boolean; tipo?: string | null; notas?: string | null; }
interface TicketSuporte { id: string; assunto: string; mensagem?: string; user_email: string; status: 'aberto' | 'fechado'; prioridade: 'baixa' | 'media' | 'alta'; created_at: string; resposta?: string; respondido_em?: string; }
interface Campanha { id: string; titulo: string; tipo: string; segmento: string; marca?: string | null; conteudo?: string | null; conteudo_html?: string | null; cliques: number; vistas: number; ativa: boolean; expira_em?: string | null; created_at: string; }

const SEGMENTO_LABEL: Record<string, string> = {
  todos: 'Todos',
  maker: 'Makers',
  consumidor: 'Clientes finais',
};

// Espelha o template automático de app/api/enviar-campanha/route.ts, para a
// pré-visualização mostrar exatamente o que o email vai ter quando a campanha
// não usa HTML personalizado.
function renderPreviewHtml(camp: Campanha): string {
  if (camp.conteudo_html?.trim()) return camp.conteudo_html;
  return `
    <!DOCTYPE html>
    <html>
    <body style="margin:0;padding:0;background:#0f0f1e;font-family:sans-serif;color:#f1f5f9;">
      <div style="max-width:600px;margin:40px auto;background:#16162d;border-radius:16px;padding:40px;border:1px solid rgba(255,255,255,0.08);">
        <div style="margin-bottom:24px;">
          <span style="color:#6366f1;font-weight:900;font-size:20px;font-style:italic;letter-spacing:-0.03em;">MAKERPRO</span>
        </div>
        <h1 style="color:#f1f5f9;font-size:24px;font-weight:900;margin:0 0 16px;letter-spacing:-0.03em;">${camp.titulo}</h1>
        <p style="color:#94a3b8;font-size:15px;line-height:1.7;margin:0 0 32px;">${(camp.conteudo ?? '').replace(/\n/g, '<br>')}</p>
        <a href="https://pp3d.pt" style="display:inline-block;background:#6366f1;color:white;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;font-size:14px;">Ver na plataforma</a>
        <p style="color:#334155;font-size:12px;margin-top:32px;">Recebeste este email porque tens conta no PP3D.</p>
      </div>
    </body>
    </html>
  `;
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = {
  page: { display: 'flex', minHeight: '100vh', background: '#080c10', color: '#f1f5f9', fontFamily: 'Inter, Arial, sans-serif' } as CSSProperties,
  sidebar: { width: 220, flexShrink: 0, borderRight: '1px solid #1e293b', padding: '28px 16px', display: 'flex', flexDirection: 'column', gap: 4 } as CSSProperties,
  sidebarTitle: { fontSize: 10, fontWeight: 800, letterSpacing: '0.15em', color: '#8a96aa', textTransform: 'uppercase', padding: '0 12px', marginBottom: 12 } as CSSProperties,
  main: { flex: 1, padding: '40px 32px', overflowY: 'auto' } as CSSProperties,
  card: { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 14, padding: 24 } as CSSProperties,
  statGrid: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 32 } as CSSProperties,
  statCard: { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 14, padding: '28px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 } as CSSProperties,
  statLabel: { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#8a96aa' } as CSSProperties,
  statValue: { fontSize: 36, fontWeight: 800, color: '#f1f5f9', lineHeight: 1 } as CSSProperties,
  tableWrap: { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 14, overflow: 'hidden' } as CSSProperties,
  thead: { background: '#0a1120', borderBottom: '1px solid #1e293b' } as CSSProperties,
  th: { padding: '12px 20px', textAlign: 'left', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8a96aa' } as CSSProperties,
  td: { padding: '14px 20px', fontSize: 14, color: '#cbd5e1', borderBottom: '1px solid #0f172a' } as CSSProperties,
  input: { width: '100%', background: '#0a1120', border: '1px solid #1e293b', borderRadius: 8, padding: '10px 14px', color: '#f1f5f9', fontSize: 14, outline: 'none', boxSizing: 'border-box' } as CSSProperties,
  label: { display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8a96aa', marginBottom: 6 } as CSSProperties,
  btn: { padding: '10px 20px', background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer' } as CSSProperties,
  badge: (bg: string, color: string) => ({ display: 'inline-block', padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: bg, color, textTransform: 'uppercase', letterSpacing: '0.05em' } as CSSProperties),
};

// ─── Sidebar button ───────────────────────────────────────────────────────────

function SideBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
        borderRadius: 10, border: 'none', width: '100%', textAlign: 'left',
        cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: 'inherit',
        background: active ? '#1e293b' : 'transparent',
        color: active ? '#93c5fd' : '#94a3b8',
        transition: 'background 0.15s, color 0.15s',
      }}
    >
      {children}
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState<'stats' | 'cupons' | 'tickets' | 'campanhas' | 'faturas' | 'thumbnails' | 'logs'>('stats');
  const [showModal, setShowModal] = useState(false);
  const [cupons, setCupons] = useState<Cupom[]>([]);
  const [tickets, setTickets] = useState<TicketSuporte[]>([]);
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  const [stats, setStats] = useState({ users: 0, tickets: 0, pedidosPendentes: 0, parceriasPendentes: 0, feedbackPendentes: 0, faturasPendentes: 0, fornecedoresSeguir: 0 });
  const [faturas, setFaturas] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [campTitulo, setCampTitulo] = useState('');
  const [campCanal, setCampCanal] = useState('novidade');
  const [campSegmento, setCampSegmento] = useState('todos');
  const [campMarca, setCampMarca] = useState<'pp3d' | 'pptronica'>('pp3d');
  const [campConteudo, setCampConteudo] = useState('');
  const [campExpira, setCampExpira] = useState('');
  const [usarHtml, setUsarHtml] = useState(false);
  const [campHtml, setCampHtml] = useState('');
  const [campStatus, setCampStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [campErro, setCampErro] = useState('');

  const [enviandoId, setEnviandoId] = useState<string | null>(null);
  const [previewCampanha, setPreviewCampanha] = useState<Campanha | null>(null);
  const [newsletterMsg, setNewsletterMsg] = useState<{ id: string; texto: string; tipo: 'ok' | 'erro' } | null>(null);
  const [respostasTicket, setRespostasTicket] = useState<Record<string, string>>({});
  const [enviandoResposta, setEnviandoResposta] = useState<string | null>(null);
  const [respostaMsg, setRespostaMsg] = useState<{ id: string; texto: string; tipo: 'ok'|'erro' } | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [{ data: cData }, { data: tData }, { data: cpData }, { count: uCount }, { count: tOpenCount }, { count: pedidosCount }, { count: parceriasCount }, { count: feedbackCount }, { data: faturasData, count: faturasCount }, { count: fornCount }] = await Promise.all([
        supabase.from('prod_cupons').select('*').order('created_at', { ascending: false }),
        supabase.from('prod_tickets_suporte').select('*').order('created_at', { ascending: false }),
        supabase.from('prod_campanhas').select('*').order('created_at', { ascending: false }),
        supabase.from('prod_perfis').select('*', { count: 'exact', head: true }),
        supabase.from('prod_tickets_suporte').select('*', { count: 'exact', head: true }).eq('status', 'aberto'),
        supabase.from('prod_pedidos_orcamento').select('*', { count: 'exact', head: true }).eq('estado', 'pendente_orcamento'),
        supabase.from('prod_parceiros_candidaturas').select('*', { count: 'exact', head: true }).eq('estado', 'novo'),
        supabase.from('prod_feedback').select('*', { count: 'exact', head: true }).eq('estado', 'pendente'),
        // Só pagamentos CONFIRMADOS sem fatura: Stripe (sem ifthenpay_order_id) ou IfThenPay pago
        supabase.from('prod_pagamentos').select('*', { count: 'exact' })
          .eq('fatura_emitida', false)
          .or('ifthenpay_order_id.is.null,ifthenpay_pago.eq.true')
          .order('created_at', { ascending: false }),
        supabase.from('prod_fornecedores').select('id', { count: 'exact', head: true })
          .eq('ativo', true).lte('proximo_seguimento', new Date().toISOString().slice(0, 10)),
      ]);
      setCupons(cData || []);
      setTickets(tData || []);
      setCampanhas(cpData || []);
      setFaturas(faturasData || []);
      setStats({ users: uCount || 0, tickets: tOpenCount || 0, pedidosPendentes: pedidosCount || 0, parceriasPendentes: parceriasCount || 0, feedbackPendentes: feedbackCount || 0, faturasPendentes: faturasCount || 0, fornecedoresSeguir: fornCount || 0 });
    } catch (err) {
      console.error('Erro ao carregar dados admin:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleCriarCampanha = async () => {
    if (!campTitulo) { setCampErro('Preenche o título.'); return; }
    if (usarHtml && !campHtml.trim()) { setCampErro('Cola o HTML do email.'); return; }
    if (!usarHtml && !campConteudo) { setCampErro('Preenche o conteúdo.'); return; }

    setCampStatus('loading'); setCampErro('');
    const { error } = await supabase.from('prod_campanhas').insert([{
      titulo: campTitulo,
      tipo: campCanal,
      segmento: campSegmento,
      marca: campMarca,
      conteudo: campConteudo,
      conteudo_html: usarHtml ? campHtml : null,
      expira_em: campExpira ? new Date(campExpira).toISOString() : null,
      ativa: true,
    }]);
    if (error) { setCampErro('Erro: ' + error.message); setCampStatus('error'); }
    else {
      setCampStatus('success');
      setCampTitulo(''); setCampConteudo(''); setCampHtml(''); setUsarHtml(false); setCampExpira('');
      fetchData();
      setTimeout(() => setCampStatus('idle'), 3000);
    }
  };

  const enviarNewsletter = async (camp: Campanha) => {
    const segLabel = SEGMENTO_LABEL[camp.segmento] ?? camp.segmento;
    if (!confirm(`Enviar "${camp.titulo}" por email a: ${segLabel}?\nRemetente: ${camp.marca === 'pptronica' ? 'PPtronica (pptronica@pp3d.pt)' : 'PP3D (geral@pp3d.pt)'}`)) return;
    setEnviandoId(camp.id); setNewsletterMsg(null);
    try {
      const res = await fetch('/api/enviar-campanha', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ campanha_id: camp.id }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erro desconhecido');
      setNewsletterMsg({ id: camp.id, texto: `✓ Enviado a ${json.enviados} utilizadores (${segLabel})`, tipo: 'ok' });
    } catch (err: unknown) {
      setNewsletterMsg({ id: camp.id, texto: err instanceof Error ? err.message : 'Erro ao enviar', tipo: 'erro' });
    } finally { setEnviandoId(null); }
  };

  const toggleCampanhaAtiva = async (camp: Campanha) => {
    const { error } = await supabase.from('prod_campanhas').update({ ativa: !camp.ativa }).eq('id', camp.id);
    if (!error) fetchData();
  };

  const deleteCoupon = async (id: number) => {
    if (!confirm('Eliminar este cupão?')) return;
    const { error } = await supabase.from('prod_cupons').delete().eq('id', id);
    if (!error) fetchData();
  };

  const toggleTicketStatus = async (id: string, current: string) => {
    const { error } = await supabase.from('prod_tickets_suporte').update({ status: current === 'aberto' ? 'fechado' : 'aberto' }).eq('id', id);
    if (!error) fetchData();
  };

  const enviarRespostaTicket = async (t: TicketSuporte) => {
    const resposta = respostasTicket[t.id]?.trim();
    if (!resposta) return;
    setEnviandoResposta(t.id); setRespostaMsg(null);
    try {
      const res = await fetch('/api/admin/suporte/responder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket_id: t.id, resposta }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erro');
      setRespostaMsg({ id: t.id, texto: '✓ Resposta enviada e email notificado', tipo: 'ok' });
      setRespostasTicket(prev => { const n = {...prev}; delete n[t.id]; return n; });
      fetchData();
    } catch (err: any) {
      setRespostaMsg({ id: t.id, texto: err.message, tipo: 'erro' });
    } finally { setEnviandoResposta(null); }
  };

  return (
    <div style={s.page}>
      {/* SIDEBAR */}
      <aside style={s.sidebar}>
        <p style={s.sidebarTitle}>Admin</p>

        <SideBtn active={activeTab === 'stats'} onClick={() => setActiveTab('stats')}>📊 Geral</SideBtn>
        <Link
          href="/admin/codigos"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🏷️ Códigos</span>
        </Link>
        <Link
          href="/admin/cores"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🎨 Cores</span>
        </Link>
        <Link
          href="/admin/calculadora"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🧮 Calculadora</span>
        </Link>
        <SideBtn active={activeTab === 'tickets'} onClick={() => setActiveTab('tickets')}>🎫 Tickets</SideBtn>
        <SideBtn active={activeTab === 'campanhas'} onClick={() => setActiveTab('campanhas')}>📣 Campanhas</SideBtn>
        <SideBtn active={activeTab === 'thumbnails'} onClick={() => setActiveTab('thumbnails')}>🖼️ Thumbnails</SideBtn>
        <SideBtn active={activeTab === 'logs'} onClick={() => setActiveTab('logs')}>📋 Logs</SideBtn>
        <SideBtn active={activeTab === 'faturas'} onClick={() => setActiveTab('faturas')}>
          🧾 Faturas
          {stats.faturasPendentes > 0 && (
            <span style={{ marginLeft: 'auto', background: '#f59e0b', color: '#000', fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 20 }}>
              {stats.faturasPendentes}
            </span>
          )}
        </SideBtn>

        <div style={{ borderTop: '1px solid #1e293b', margin: '8px 0' }} />

        <Link
          href="/admin/pedidos"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>📋 Orçamentos</span>
          {stats.pedidosPendentes > 0 && (
            <span style={{ background: '#f59e0b', color: '#000', fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 20 }}>
              {stats.pedidosPendentes}
            </span>
          )}
        </Link>

        <Link
          href="/admin/loja"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🛒 Loja</span>
        </Link>

        <Link
          href="/admin/produtos"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🖼️ Fotos dos Designs</span>
        </Link>

        <Link
          href="/admin/reviews"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>⭐ Reviews</span>
        </Link>

        <Link
          href="/admin/galeria"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🖼️ Galeria</span>
        </Link>

        <Link
          href="/admin/utilizadores"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>👤 Utilizadores</span>
        </Link>

        <Link
          href="/admin/feedback"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>💬 Feedback</span>
          {stats.feedbackPendentes > 0 && (
            <span style={{ background: '#f59e0b', color: '#000', fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 20 }}>
              {stats.feedbackPendentes}
            </span>
          )}
        </Link>

        <Link
          href="/admin/inqueritos"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>📝 Inquéritos</span>
        </Link>

        <Link
          href="/admin/revendedores"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🏷️ Revendedores — condições, códigos e ficheiros</span>
        </Link>

        <Link
          href="/admin/fornecedores"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🚚 Fornecedores</span>
          {stats.fornecedoresSeguir > 0 && (
            <span title="Seguimentos em atraso" style={{ background: '#f87171', color: '#000', fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 20 }}>
              {stats.fornecedoresSeguir}
            </span>
          )}
        </Link>

        <Link
          href="/admin/loja/parceiros/candidaturas"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🤝 Parcerias</span>
          {stats.parceriasPendentes > 0 && (
            <span style={{ background: '#f59e0b', color: '#000', fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 20 }}>
              {stats.parceriasPendentes}
            </span>
          )}
        </Link>

        {process.env.NEXT_PUBLIC_STUDIO_URL && (
          <a
            href={process.env.NEXT_PUBLIC_STUDIO_URL}
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'flex', alignItems: 'center',
              padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
              color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
            }}
            onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >
            <span>🎨 Studio de Campanhas</span>
          </a>
        )}

        <Link
          href="/admin/campanhas"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🖼️ Fotos de Loja</span>
        </Link>

        <Link
          href="/admin/marketing"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🚀 Marketing</span>
        </Link>

        <Link
          href="/admin/plano"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>🎯 Plano anual</span>
        </Link>

        <Link
          href="/admin/newsletter"
          style={{
            display: 'flex', alignItems: 'center',
            padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
            color: '#94a3b8', textDecoration: 'none', transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e293b')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span>📰 Newsletter Makers</span>
        </Link>
      </aside>

      {/* MAIN */}
      <main style={s.main}>

        {/* Modal cupão */}
        {showModal && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div style={{ position: 'relative', background: '#0f172a', border: '1px solid #1e293b', borderRadius: 20, padding: 8, width: '100%', maxWidth: 480 }}>
              <button onClick={() => setShowModal(false)} style={{ position: 'absolute', top: 16, right: 16, background: 'none', border: 'none', color: '#8a96aa', cursor: 'pointer', fontSize: 20 }}>✕</button>
              <CreateCouponForm onSuccess={() => { fetchData(); setShowModal(false); }} onClose={() => setShowModal(false)} />
            </div>
          </div>
        )}

        {/* ── TAB: GERAL ── */}
        {activeTab === 'stats' && (
          <>
            <h1 style={{ margin: '0 0 24px', fontSize: 24, fontWeight: 800 }}>Painel Geral</h1>
            <div style={s.statGrid}>
              <div style={s.statCard}>
                <span style={{ fontSize: 28 }}>👥</span>
                <p style={s.statLabel}>Utilizadores</p>
                <p style={s.statValue}>{loading ? '…' : stats.users}</p>
              </div>
              <div style={s.statCard}>
                <span style={{ fontSize: 28 }}>🎫</span>
                <p style={s.statLabel}>Tickets Abertos</p>
                <p style={s.statValue}>{loading ? '…' : stats.tickets}</p>
              </div>
              <div style={s.statCard}>
                <span style={{ fontSize: 28 }}>📣</span>
                <p style={s.statLabel}>Campanhas Ativas</p>
                <p style={s.statValue}>{loading ? '…' : campanhas.filter(c => c.ativa).length}</p>
              </div>
              <Link href="/admin/pedidos" style={{ textDecoration: 'none' }}>
                <div style={{ ...s.statCard, borderColor: stats.pedidosPendentes > 0 ? '#f59e0b40' : '#1e293b', cursor: 'pointer' }}>
                  <span style={{ fontSize: 28 }}>📋</span>
                  <p style={s.statLabel}>Orçamentos Pendentes</p>
                  <p style={{ ...s.statValue, color: stats.pedidosPendentes > 0 ? '#f59e0b' : '#f1f5f9' }}>{loading ? '…' : stats.pedidosPendentes}</p>
                </div>
              </Link>
            </div>

            <Carteira />
          </>
        )}

        {/* ── TAB: THUMBNAILS ── */}
        {activeTab === 'thumbnails' && <ThumbnailsTab />}

        {/* ── TAB: LOGS ── */}
        {activeTab === 'logs' && <LogsTab />}

        {/* ── TAB: FATURAS ── */}
        {activeTab === 'faturas' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
              <div>
                <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>🧾 Faturas pendentes</h1>
                <p style={{ margin: '4px 0 0', color: '#8a96aa', fontSize: 13 }}>
                  Emite cada fatura no FIZ e clica em "Marcar emitida". O cliente foi informado que recebe em até 24h.
                </p>
              </div>
            </div>
            {faturas.length === 0 ? (
              <div style={{ ...s.card, textAlign: 'center', color: '#8a96aa', fontStyle: 'italic', padding: '48px 24px' }}>
                ✅ Sem faturas pendentes.
              </div>
            ) : (
              <div style={s.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead style={s.thead}>
                    <tr>
                      {['Data', 'Nome / Email / NIF', 'Plano', 'Valor', 'Ação'].map(h => (
                        <th key={h} style={s.th}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {faturas.map((f: any) => (
                      <tr key={f.id}>
                        <td style={{ ...s.td, fontSize: 12, color: '#8a96aa', whiteSpace: 'nowrap' }}>
                          {new Date(f.created_at).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td style={s.td}>
                          <p style={{ margin: '0 0 2px', fontWeight: 600, color: '#f1f5f9' }}>{f.user_name || '—'}</p>
                          <p style={{ margin: '0 0 2px', fontSize: 12, color: '#8a96aa' }}>{f.user_email}</p>
                          <p style={{ margin: 0, fontSize: 11, color: '#8a96aa' }}>NIF: {f.user_nif || 'não indicado'}</p>
                        </td>
                        <td style={s.td}>
                          <p style={{ margin: 0, fontWeight: 600 }}>{f.plano_nome || f.descricao}</p>
                          <p style={{ margin: '2px 0 0', fontSize: 11, color: '#8a96aa' }}>{f.tipo}</p>
                        </td>
                        <td style={{ ...s.td, fontWeight: 700, color: '#86efac' }}>{Number(f.valor).toFixed(2)}€</td>
                        <td style={{ ...s.td, display: 'flex', gap: 8, alignItems: 'center' }}>
                          <a
                            href="https://app.fiz.co"
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ ...s.btn, fontSize: 11, padding: '6px 12px', textDecoration: 'none', display: 'inline-block' }}
                          >
                            Abrir FIZ →
                          </a>
                          <button
                            onClick={async () => {
                              await supabase.from('prod_pagamentos').update({ fatura_emitida: true, fatura_emitida_em: new Date().toISOString() }).eq('id', f.id);
                              fetchData();
                            }}
                            style={{ ...s.btn, fontSize: 11, padding: '6px 12px', background: '#14532d', color: '#86efac' }}
                          >
                            ✓ Marcar emitida
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* ── TAB: CUPÕES ── */}
        {activeTab === 'cupons' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>Códigos da loja</h1>
              <button onClick={() => setShowModal(true)} style={{ ...s.btn, display: 'flex', alignItems: 'center', gap: 8 }}>
                + Novo Cupão
              </button>
            </div>
            <div style={s.tableWrap}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={s.thead}>
                  <tr>
                    {['Código', 'Efeito', 'Usos', 'Estado', ''].map(h => (
                      <th key={h} style={s.th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cupons.length === 0 ? (
                    <tr><td colSpan={5} style={{ ...s.td, textAlign: 'center', color: '#8a96aa', fontStyle: 'italic', padding: '40px 20px' }}>Sem cupões criados.</td></tr>
                  ) : cupons.map(c => (
                    <tr key={c.id}>
                      <td style={{ ...s.td, fontFamily: 'monospace', color: '#93c5fd', fontWeight: 700 }}>{c.codigo}</td>
                      <td style={s.td}>
                        {c.tipo === 'sem_pagamento' ? <span style={{ color: '#2dd4bf', fontWeight: 700 }}>Sem pagamento</span> : `${c.desconto_percent}%`}
                        {c.notas && <div style={{ fontSize: 11, color: '#8a96aa' }}>{c.notas}</div>}
                      </td>
                      <td style={{ ...s.td, color: '#8a96aa' }}>{c.usos_atuais} / {c.max_usos}</td>
                      <td style={s.td}>
                        <span style={s.badge(c.ativo ? '#14532d' : '#1e293b', c.ativo ? '#86efac' : '#64748b')}>
                          {c.ativo ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td style={{ ...s.td, textAlign: 'right' }}>
                        <button onClick={() => deleteCoupon(c.id)} style={{ background: 'none', border: 'none', color: '#8a96aa', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>Eliminar</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ── TAB: TICKETS ── */}
        {activeTab === 'tickets' && (
          <>
            <h1 style={{ margin: '0 0 24px', fontSize: 24, fontWeight: 800 }}>Tickets de Suporte</h1>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {tickets.length === 0 ? (
                <div style={{ ...s.card, textAlign: 'center', color: '#8a96aa', fontStyle: 'italic', padding: '48px 24px' }}>Sem tickets pendentes.</div>
              ) : tickets.map(t => (
                <div key={t.id} style={{ ...s.card, display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Cabeçalho */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                        <span style={s.badge(t.prioridade === 'alta' ? '#7f1d1d' : t.prioridade === 'media' ? '#1e3a5f' : '#1e293b', t.prioridade === 'alta' ? '#fca5a5' : t.prioridade === 'media' ? '#93c5fd' : '#64748b')}>
                          {t.prioridade}
                        </span>
                        <span style={s.badge(t.status === 'aberto' ? '#14532d' : '#1e293b', t.status === 'aberto' ? '#86efac' : '#64748b')}>
                          {t.status}
                        </span>
                        <span style={{ fontSize: 12, color: '#8a96aa' }}>{new Date(t.created_at).toLocaleString('pt-PT')}</span>
                      </div>
                      <p style={{ margin: '0 0 4px', fontWeight: 700, fontSize: 16, color: '#f1f5f9' }}>{t.assunto}</p>
                      <p style={{ margin: 0, fontSize: 13, color: '#8a96aa' }}>{t.user_email}</p>
                    </div>
                    <button onClick={() => toggleTicketStatus(t.id, t.status)}
                      style={{ ...s.btn, background: t.status === 'aberto' ? '#f59e0b' : '#1e293b', color: t.status === 'aberto' ? '#000' : '#94a3b8', flexShrink: 0, fontSize: 12, padding: '6px 14px' }}>
                      {t.status === 'aberto' ? 'Fechar' : 'Reabrir'}
                    </button>
                  </div>

                  {/* Mensagem do utilizador */}
                  {t.mensagem && (
                    <div style={{ background: '#080c10', borderRadius: 8, padding: '12px 14px' }}>
                      <p style={{ margin: '0 0 4px', fontSize: 11, color: '#8a96aa', textTransform: 'uppercase' }}>Mensagem</p>
                      <p style={{ margin: 0, fontSize: 13, color: '#94a3b8', whiteSpace: 'pre-wrap' }}>{t.mensagem}</p>
                    </div>
                  )}

                  {/* Resposta existente */}
                  {t.resposta && (
                    <div style={{ background: '#0f2a1a', border: '1px solid #166534', borderRadius: 8, padding: '12px 14px' }}>
                      <p style={{ margin: '0 0 4px', fontSize: 11, color: '#86efac', textTransform: 'uppercase' }}>Resposta enviada</p>
                      <p style={{ margin: 0, fontSize: 13, color: '#d1fae5', whiteSpace: 'pre-wrap' }}>{t.resposta}</p>
                    </div>
                  )}

                  {/* Campo de resposta */}
                  {t.status === 'aberto' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <textarea
                        value={respostasTicket[t.id] ?? ''}
                        onChange={e => setRespostasTicket(prev => ({ ...prev, [t.id]: e.target.value }))}
                        placeholder="Escreve a resposta ao utilizador…"
                        rows={3}
                        style={{ ...s.input, resize: 'vertical' }}
                      />
                      {respostaMsg?.id === t.id && (
                        <p style={{ margin: 0, fontSize: 12, color: respostaMsg.tipo === 'ok' ? '#86efac' : '#f87171' }}>{respostaMsg.texto}</p>
                      )}
                      <button
                        onClick={() => enviarRespostaTicket(t)}
                        disabled={enviandoResposta === t.id || !respostasTicket[t.id]?.trim()}
                        style={{ ...s.btn, alignSelf: 'flex-end', opacity: !respostasTicket[t.id]?.trim() ? 0.5 : 1 }}
                      >
                        {enviandoResposta === t.id ? 'A enviar…' : '✉ Responder e notificar'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {/* ── TAB: CAMPANHAS ── */}
        {activeTab === 'campanhas' && (
          <>
            <h1 style={{ margin: '0 0 24px', fontSize: 24, fontWeight: 800 }}>Campanhas</h1>

            {/* Criar campanha */}
            <div style={{ ...s.card, marginBottom: 24 }}>
              <h2 style={{ margin: '0 0 20px', fontSize: 16, fontWeight: 700 }}>Nova Campanha</h2>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 16, marginBottom: 16 }}>
                <div>
                  <label style={s.label}>Título</label>
                  <input style={s.input} value={campTitulo} onChange={e => setCampTitulo(e.target.value)} placeholder="Ex: Promoção Flash" />
                </div>
                <div>
                  <label style={s.label}>Canal</label>
                  <select style={s.input} value={campCanal} onChange={e => setCampCanal(e.target.value)}>
                    <option value="novidade">Feed da App (Novidade)</option>
                    <option value="banner">Banner Principal</option>
                    <option value="email">Email</option>
                    <option value="promo">Promoção</option>
                  </select>
                </div>
                <div>
                  <label style={s.label}>Marca (remetente do email)</label>
                  <select style={s.input} value={campMarca} onChange={e => setCampMarca(e.target.value as 'pp3d' | 'pptronica')}>
                    <option value="pp3d">PP3D — geral@pp3d.pt (respostas: pp3d.pt@gmail.com)</option>
                    <option value="pptronica">PPtronica — pptronica@pp3d.pt (respostas: pptronica@gmail.com)</option>
                  </select>
                </div>
                <div>
                  <label style={s.label}>Enviar para</label>
                  <select style={s.input} value={campSegmento} onChange={e => setCampSegmento(e.target.value)}>
                    <option value="todos">Todos os utilizadores</option>
                    <option value="maker">Makers</option>
                    <option value="consumidor">Clientes finais</option>
                  </select>
                </div>
                <div>
                  <label style={s.label}>Expira em (opcional)</label>
                  <input
                    type="datetime-local"
                    style={s.input}
                    value={campExpira}
                    onChange={e => setCampExpira(e.target.value)}
                  />
                </div>
              </div>

              {/* Toggle modo HTML */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <button
                  type="button"
                  onClick={() => setUsarHtml(v => !v)}
                  style={{
                    width: 38, height: 22, borderRadius: 20, border: 'none', cursor: 'pointer',
                    background: usarHtml ? '#4f46e5' : '#1e293b', position: 'relative', transition: 'background 0.2s',
                  }}
                >
                  <span style={{
                    position: 'absolute', top: 2, left: usarHtml ? 18 : 2,
                    width: 18, height: 18, borderRadius: '50%', background: '#fff',
                    transition: 'left 0.2s',
                  }} />
                </button>
                <span style={{ fontSize: 13, fontWeight: 600, color: usarHtml ? '#a5b4fc' : '#94a3b8' }}>
                  Editor HTML personalizado
                </span>
                <span style={{ fontSize: 11, color: '#8a96aa' }}>
                  {usarHtml ? '— controla todo o design do email' : '— usa o template automático (título + texto)'}
                </span>
              </div>

              {!usarHtml ? (
                <div style={{ marginBottom: 16 }}>
                  <label style={s.label}>Conteúdo</label>
                  <textarea style={{ ...s.input, height: 100, resize: 'vertical' }} value={campConteudo} onChange={e => setCampConteudo(e.target.value)} placeholder="Escreve aqui..." />
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                  <div>
                    <label style={s.label}>HTML do email</label>
                    <textarea
                      style={{ ...s.input, height: 280, resize: 'vertical', fontFamily: 'monospace', fontSize: 12, lineHeight: 1.5 }}
                      value={campHtml}
                      onChange={e => setCampHtml(e.target.value)}
                      placeholder={`<div style="background:#0f0f1e;padding:40px;color:#fff">\n  <h1>O teu título aqui</h1>\n  <p>O teu texto...</p>\n</div>`}
                    />
                  </div>
                  <div>
                    <label style={s.label}>Pré-visualização</label>
                    <div style={{ height: 280, overflow: 'auto', background: '#fff', borderRadius: 8, border: '1px solid #1e293b' }}>
                      {campHtml.trim() ? (
                        <div dangerouslySetInnerHTML={{ __html: campHtml }} />
                      ) : (
                        <div style={{ padding: 20, color: '#94a3b8', fontSize: 13, fontFamily: 'Inter, Arial, sans-serif' }}>
                          A pré-visualização aparece aqui…
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {campErro && <p style={{ color: '#f87171', fontSize: 13, marginBottom: 12 }}>{campErro}</p>}
              <button
                onClick={handleCriarCampanha}
                disabled={campStatus === 'loading'}
                style={{ ...s.btn, width: '100%', padding: '14px', background: campStatus === 'success' ? '#16a34a' : '#1d4ed8' }}
              >
                {campStatus === 'loading' ? 'A publicar…' : campStatus === 'success' ? '✓ Publicada com sucesso!' : 'Publicar Campanha'}
              </button>
            </div>

            {/* Lista campanhas */}
            <div style={s.tableWrap}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={s.thead}>
                  <tr>
                    {['Campanha', 'Canal', 'Enviar para', 'Cliques', 'Expira', 'Newsletter', 'Estado'].map(h => (
                      <th key={h} style={s.th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {campanhas.length === 0 ? (
                    <tr><td colSpan={7} style={{ ...s.td, textAlign: 'center', color: '#8a96aa', fontStyle: 'italic', padding: '40px 20px' }}>Sem campanhas criadas.</td></tr>
                  ) : campanhas.map(camp => {
                    const expirada = !!camp.expira_em && new Date(camp.expira_em) < new Date();
                    return (
                    <tr key={camp.id}>
                      <td style={s.td}>
                        <p style={{ margin: '0 0 2px', fontWeight: 600, color: '#f1f5f9' }}>{camp.titulo}</p>
                        {camp.conteudo_html && (
                          <span style={{ fontSize: 10, color: '#a5b4fc' }}>✦ HTML personalizado</span>
                        )}
                        {newsletterMsg?.id === camp.id && (
                          <p style={{ margin: '4px 0 0', fontSize: 11, color: newsletterMsg.tipo === 'ok' ? '#86efac' : '#f87171' }}>{newsletterMsg.texto}</p>
                        )}
                      </td>
                      <td style={{ ...s.td, color: '#8a96aa', fontSize: 12 }}>{camp.tipo}</td>
                      <td style={s.td}>
                        <span style={s.badge('rgba(99,102,241,0.15)', '#a5b4fc')}>
                          {SEGMENTO_LABEL[camp.segmento] ?? camp.segmento ?? 'Todos'}
                        </span>
                        {camp.marca === 'pptronica' && <span style={{ ...s.badge('rgba(6,182,212,0.15)', '#67e8f9'), marginLeft: 6 }}>PPtronica</span>}
                      </td>
                      <td style={{ ...s.td, fontFamily: 'monospace', color: '#93c5fd' }}>{camp.cliques}</td>
                      <td style={s.td}>
                        {camp.expira_em ? (
                          <span style={{ fontSize: 12, color: expirada ? '#f87171' : '#94a3b8' }}>
                            {expirada ? '⏰ Expirou' : new Date(camp.expira_em).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                          </span>
                        ) : (
                          <span style={{ fontSize: 12, color: '#8a96aa' }}>Sem prazo</span>
                        )}
                      </td>
                      <td style={s.td}>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            onClick={() => setPreviewCampanha(camp)}
                            style={{ ...s.btn, padding: '6px 12px', fontSize: 12, background: '#1e293b', color: '#a5b4fc' }}
                          >
                            👁 Pré-visualizar
                          </button>
                          <button
                            onClick={() => enviarNewsletter(camp)}
                            disabled={enviandoId === camp.id}
                            style={{ ...s.btn, padding: '6px 14px', fontSize: 12, background: '#1e293b', color: '#93c5fd', opacity: enviandoId === camp.id ? 0.5 : 1 }}
                          >
                            {enviandoId === camp.id ? 'A enviar…' : '✉ Email'}
                          </button>
                        </div>
                      </td>
                      <td style={s.td}>
                        <button
                          onClick={() => toggleCampanhaAtiva(camp)}
                          style={{
                            ...s.badge(camp.ativa ? '#14532d' : '#1e293b', camp.ativa ? '#86efac' : '#64748b'),
                            border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                          }}
                        >
                          {camp.ativa ? 'Ativa' : 'Inativa'}
                        </button>
                      </td>
                    </tr>
                  );})}
                </tbody>
              </table>
            </div>
          </>
        )}

      </main>

      {previewCampanha && (
        <div
          onClick={() => setPreviewCampanha(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ background: '#0a1120', border: '1px solid #1e293b', borderRadius: 16, width: '100%', maxWidth: 680, maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #1e293b' }}>
              <div>
                <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: '#f1f5f9' }}>{previewCampanha.titulo}</p>
                <p style={{ margin: '2px 0 0', fontSize: 11, color: '#8a96aa' }}>
                  Pré-visualização do email · {SEGMENTO_LABEL[previewCampanha.segmento] ?? previewCampanha.segmento ?? 'Todos'}
                </p>
              </div>
              <button
                onClick={() => setPreviewCampanha(null)}
                style={{ background: 'transparent', border: 'none', color: '#8a96aa', fontSize: 20, cursor: 'pointer', lineHeight: 1, padding: 4 }}
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>
            <iframe
              title="Pré-visualização da campanha"
              srcDoc={renderPreviewHtml(previewCampanha)}
              style={{ flex: 1, border: 'none', width: '100%', minHeight: 480, background: '#fff' }}
              sandbox=""
            />
            <div style={{ padding: '12px 20px', borderTop: '1px solid #1e293b', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={() => setPreviewCampanha(null)} style={{ ...s.btn, background: '#1e293b', color: '#cbd5e1' }}>Fechar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
