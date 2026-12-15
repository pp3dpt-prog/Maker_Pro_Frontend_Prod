'use client';
import ResgatarCodigo from '@/components/ResgatarCodigo';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import Link from 'next/link';
import StarRating from '@/components/StarRating';
import ReviewModal from '@/components/ReviewModal';
import PainelParceiro from '@/components/parceiro/PainelParceiro';

type Perfil = {
  id: string;
  email: string;
  role: string | null;
  plano: string;
  prod_planos?: { nome: string } | null;
  tipo_utilizador: string;
  downloads_mes: number;
  downloads_limite: number;
};

type UserAsset = {
  id: string;
  design_id: string;
  nome_personalizado: string;
  stl_url: string;
  last_rendered_at: string;
  is_archived: boolean;
};

type Encomenda = {
  id: string;
  numero: number;
  created_at: string;
  estado: string;
  entrega: string | null;
  total_cents: number;
  codigo_rastreio: string | null;
  transportadora: string | null;
  url_rastreio: string | null;
  prazo_pagamento?: string | null;
  data_vencimento?: string | null;
};

type PedidoReparacao = {
  id: string;
  equipamento: string | null;
  aparelho_marca?: string | null;
  aparelho_modelo?: string | null;
  aparelho_numero_serie?: string | null;
  aparelho_acessorios?: string[] | null;
  problema_descricao: string | null;
  estado: string;
  preco_estimado: number | null;
  prazo_entrega_dias: number | null;
  created_at: string;
  referencia?: string | null;
};

type NotaReparacao = {
  id: string;
  texto: string;
  criado_em: string;
  anexos: { nome: string; tipo: string; url: string | null }[];
};

const ESTADO_ENCOMENDA: Record<string, { label: string; cor: string }> = {
  orcamento: { label: 'A orçamentar', cor: '#fbbf24' },
  aguarda_pagamento: { label: 'Aguarda pagamento', cor: '#60a5fa' },
  pendente: { label: 'Pendente', cor: '#94a3b8' },
  confirmado: { label: 'Confirmada', cor: '#2dd4bf' },
  pago: { label: 'Pago', cor: '#34d399' },
  enviado: { label: 'Enviado', cor: '#a78bfa' },
  entregue: { label: 'Entregue', cor: '#6ee7b7' },
  cancelado: { label: 'Cancelado', cor: '#f87171' },
};

const ESTADO_REPARACAO: Record<string, { label: string; cor: string }> = {
  pendente_orcamento: { label: 'A aguardar orçamento', cor: '#fbbf24' },
  orcamento_enviado: { label: 'Orçamento enviado', cor: '#60a5fa' },
  aceite: { label: 'Aceite', cor: '#4ade80' },
  recusado: { label: 'Recusado', cor: '#f87171' },
  aguardar_pecas: { label: 'A aguardar peças', cor: '#fbbf24' },
  em_producao: { label: 'Em reparação', cor: '#a78bfa' },
  enviado: { label: 'Enviado', cor: '#a78bfa' },
  concluido: { label: 'Concluído', cor: '#6ee7b7' },
  cancelado: { label: 'Cancelado', cor: '#f87171' },
};

export default function Dashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'conta' | 'plano' | 'projetos' | 'suporte' | 'encomendas' | 'reparacoes' | 'parceiro'>('conta');
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [assets, setAssets] = useState<UserAsset[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [encomendas, setEncomendas] = useState<Encomenda[]>([]);
  const [reparacoes, setReparacoes] = useState<PedidoReparacao[]>([]);
  const [notasRep, setNotasRep] = useState<Record<string, NotaReparacao[]>>({});
  const [loading, setLoading] = useState(true);
  const [showReview, setShowReview] = useState(false);
  const [respondendo, setRespondendo] = useState<string | null>(null);

  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab && ['conta', 'plano', 'projetos', 'suporte', 'encomendas', 'reparacoes', 'parceiro'].includes(tab)) setActiveTab(tab as any);
  }, []);

  useEffect(() => {
    let settled = false;

    async function carregarDados(user_id: string) {
      try {
        const { data: perfilData } = await supabase
          .from('prod_perfis')
          .select('id, email, role, plano, tipo_utilizador, downloads_mes, downloads_limite, prod_planos(nome)')
          .eq('id', user_id)
          .maybeSingle();
        if (perfilData) setPerfil(perfilData as unknown as Perfil);

        const { data: assetsData } = await supabase
          .from('prod_user_assets')
          .select('*')
          .eq('user_id', user_id)
          .order('last_rendered_at', { ascending: false });
        if (assetsData) setAssets(assetsData as UserAsset[]);

        const { data: ticketsData } = await supabase
          .from('prod_tickets_suporte')
          .select('id, assunto, mensagem, status, prioridade, resposta, respondido_em, created_at')
          .eq('user_id', user_id)
          .order('created_at', { ascending: false });
        if (ticketsData) setTickets(ticketsData);

        const { data: encomendasData } = await supabase
          .from('prod_loja_encomendas')
          .select('id, numero, created_at, estado, entrega, total_cents, codigo_rastreio, transportadora, url_rastreio, prazo_pagamento, data_vencimento')
          .eq('user_id', user_id)
          .is('revendedor_id', null)
          .order('created_at', { ascending: false });
        if (encomendasData) setEncomendas(encomendasData as Encomenda[]);

        const { data: reparacoesData } = await supabase
          .from('prod_pedidos_orcamento')
          .select('id, referencia, equipamento, aparelho_marca, aparelho_modelo, aparelho_numero_serie, aparelho_acessorios, problema_descricao, estado, preco_estimado, prazo_entrega_dias, created_at')
          .eq('user_id', user_id)
          .eq('tipo_pedido', 'reparacao')
          .order('created_at', { ascending: false });
        if (reparacoesData) setReparacoes(reparacoesData as PedidoReparacao[]);
        if (reparacoesData?.length) {
          fetch('/api/conta/reparacoes/notas').then(r => (r.ok ? r.json() : null))
            .then(j => { if (j?.notas) setNotasRep(j.notas); }).catch(() => {});
        }
      } catch (_) {
        // erro de rede — não bloquear o loading
      }
    }

    // Verificação imediata — getUser() valida o token com o servidor Supabase,
    // evitando sessões "penduradas" onde o cookie existe mas o token expirou.
    supabase.auth.getUser().then(async ({ data: { user }, error }) => {
      if (error || !user) {
        router.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      } else {
        await carregarDados(user.id);
      }
      if (!settled) { settled = true; setLoading(false); }
    }).catch(() => {
      router.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      if (!settled) { settled = true; setLoading(false); }
    });

    // Reativo: detetar logout enquanto a página está aberta
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (!session && event === 'INITIAL_SESSION')) {
        router.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        if (!settled) { settled = true; setLoading(false); }
      }
    });

    // Failsafe: liberta o loading após 10s
    const timer = setTimeout(() => {
      if (!settled) { settled = true; setLoading(false); }
    }, 10000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, [router]);

  if (loading) return (
    <div style={{ background: '#0f172a', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontFamily: 'sans-serif' }}>
      A carregar o teu painel…
    </div>
  );

  const downloadsRestantes = Math.max(0, (perfil?.downloads_limite ?? 3) - (perfil?.downloads_mes ?? 0));
  const temLicencaComercial = perfil?.plano?.startsWith('comercial');

  async function avaliarTicket(ticket_id: string, avaliacao: number) {
    await fetch('/api/suporte/avaliar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket_id, avaliacao }),
    });
    setTickets(prev => prev.map(t => t.id === ticket_id ? { ...t, avaliacao } : t));
  }

  async function responderOrcamento(pedido_id: string, resposta: 'aceitar' | 'recusar') {
    setRespondendo(pedido_id);
    try {
      const res = await fetch('/api/orcamento/responder-logado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedido_id, resposta }),
      });
      const json = await res.json();
      if (res.ok) {
        setReparacoes(prev => prev.map(r => r.id === pedido_id ? { ...r, estado: json.estado } : r));
      } else {
        alert(json.error || 'Não foi possível guardar a resposta.');
      }
    } finally {
      setRespondendo(null);
    }
  }

  return (
    <>
    {showReview && <ReviewModal onClose={() => setShowReview(false)} />}
    <div style={{ display: 'flex', minHeight: '100vh', backgroundColor: '#0f172a', color: 'white', fontFamily: 'sans-serif' }}>

      {/* SIDEBAR */}
      <aside style={{ width: '280px', borderRight: '1px solid #1e293b', padding: '30px', display: 'flex', flexDirection: 'column' }}>
        <h2 style={{ fontSize: '11px', color: '#8a96aa', marginBottom: '25px', textTransform: 'uppercase', letterSpacing: '1px' }}>
          Painel
        </h2>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
          {[
            { id: 'conta',      label: '👤 Resumo da Conta' },
            { id: 'plano',      label: '🎯 Plano & Downloads' },
            { id: 'projetos',   label: '📂 Meus Ficheiros STL' },
            { id: 'encomendas', label: '📦 Encomendas' },
            { id: 'reparacoes', label: '🔧 Reparações' },
            { id: 'suporte',    label: '🎫 Suporte' },
            ...(perfil?.tipo_utilizador === 'revendedor'
              ? [{ id: 'parceiro', label: '🤝 Encomendas de Parceiro' }]
              : []),
          ].map((item) => (
            <button key={item.id} onClick={() => setActiveTab(item.id as any)}
              style={{ padding: '12px 16px', borderRadius: '10px', border: 'none', textAlign: 'left', cursor: 'pointer', backgroundColor: activeTab === item.id ? '#1e293b' : 'transparent', color: activeTab === item.id ? '#3b82f6' : '#94a3b8', fontWeight: 'bold', fontFamily: 'inherit' }}>
              {item.label}
            </button>
          ))}
        </nav>
        {(perfil?.role === 'admin' || perfil?.tipo_utilizador === 'maker') && (
          <Link href="/makers/calculadora" style={{ display: 'block', textAlign: 'center', padding: '12px', marginBottom: '10px', background: 'transparent', color: '#60a5fa', border: '1px solid #1e40af', borderRadius: '10px', fontSize: '13px', fontWeight: 'bold', textDecoration: 'none' }}>
            🧮 Calculadora de custos
          </Link>
        )}
        <Link href="/produtos" style={{ display: 'block', textAlign: 'center', padding: '12px', marginBottom: '10px', background: '#2563eb', color: 'white', borderRadius: '10px', fontSize: '13px', fontWeight: 'bold', textDecoration: 'none' }}>
          🛍️ Ver Catálogo
        </Link>
        <button onClick={() => setShowReview(true)}
          style={{ padding: '10px', background: 'transparent', color: '#f59e0b', border: '1px solid #451a00', borderRadius: '10px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold', fontFamily: 'inherit', width: '100%', marginBottom: 8 }}>
          ⭐ Avaliar a PP3D
        </button>
        <Link href="/update-password" style={{ display: 'block', textAlign: 'center', padding: '10px', marginBottom: 8, background: 'transparent', color: '#94a3b8', border: '1px solid #334155', borderRadius: '10px', fontSize: '13px', fontWeight: 'bold', textDecoration: 'none' }}>
          🔑 Alterar palavra-passe
        </Link>
        <form action="/api/auth/signout" method="POST" style={{ margin: 0 }}>
          <button type="submit"
            style={{ padding: '12px', background: 'transparent', color: '#f87171', border: '1px solid #451a1a', borderRadius: '10px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold', fontFamily: 'inherit', width: '100%' }}>
            Sair
          </button>
        </form>
      </aside>

      {/* CONTEÚDO */}
      <main style={{ flex: 1, padding: '50px', overflowY: 'auto' }}>

        {/* ABA CONTA */}
        {activeTab === 'conta' && (
          <div style={{ maxWidth: '900px' }}>
            <h1 style={{ fontSize: '28px', fontWeight: 'bold', marginBottom: '35px' }}>
              Olá, {perfil?.email?.split('@')[0]}
            </h1>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px', marginBottom: '40px' }}>
              <StatCard label="PLANO ATIVO" value={perfil?.prod_planos?.nome ?? perfil?.plano ?? 'Gratuito'} color="#4ade80" />
              <StatCard label="DOWNLOADS RESTANTES" value={String(downloadsRestantes)} color="#3b82f6" />
              <StatCard label="FICHEIROS STL" value={String(assets.length)} color="#a78bfa" />
            </div>
            {perfil?.tipo_utilizador === 'revendedor' && (
              <div style={{ padding: '30px', background: '#1e293b', borderRadius: '20px', border: '1px solid #334155', marginBottom: '20px' }}>
                <h4 style={{ margin: '0 0 12px', fontSize: '16px' }}>🤝 Conta de Parceiro/Revendedor</h4>
                <p style={{ margin: '0 0 12px', color: '#94a3b8', fontSize: '14px' }}>
                  Encomenda peças do teu catálogo com o teu desconto de parceiro e vê logo o teu lucro.
                </p>
                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                  <Link href="/empresas" style={{ color: '#60a5fa', fontWeight: 700, fontSize: '13px', textDecoration: 'none' }}>
                    Ver catálogo para empresas →
                  </Link>
                  <button onClick={() => setActiveTab('parceiro')}
                    style={{ background: 'none', border: 'none', padding: 0, color: '#60a5fa', fontWeight: 700, fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit' }}>
                    Fazer encomenda →
                  </button>
                </div>
              </div>
            )}
            <div style={{ padding: '30px', background: '#1e293b', borderRadius: '20px', border: '1px solid #334155' }}>
              <h4 style={{ marginBottom: '20px', fontSize: '16px' }}>🛡️ Estado da Licença</h4>
              <p style={{ color: '#94a3b8', fontSize: '14px' }}>
                {temLicencaComercial
                  ? '✅ Licença Comercial Ativa — podes vender as peças impressas.'
                  : '❌ Uso Pessoal — faz upgrade para um plano comercial para vender as tuas impressões.'}
              </p>
              {!temLicencaComercial && (
                <a href="/pricing" style={{ display: 'inline-block', marginTop: '12px', color: '#60a5fa', fontWeight: 700, fontSize: '13px', textDecoration: 'none' }}>
                  Ver planos comerciais →
                </a>
              )}
            </div>
            <ResgatarCodigo onResgatado={() => window.location.reload()} />
          </div>
        )}

        {/* ABA PARCEIRO / REVENDEDOR */}
        {activeTab === 'parceiro' && perfil?.tipo_utilizador === 'revendedor' && (
          <div style={{ maxWidth: '1200px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '8px' }}>Encomendas de Parceiro</h1>
            <p style={{ color: '#8a96aa', fontSize: '14px', marginBottom: '24px' }}>
              Escolhe as peças no catálogo ou escreve o código, indica quantidades e personalização, e vê logo quanto gastas e quanto ganhas.
            </p>
            <PainelParceiro />
          </div>
        )}

        {/* ABA PLANO */}
        {activeTab === 'plano' && (
          <div style={{ maxWidth: '900px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '8px' }}>Plano & Downloads</h1>
            <p style={{ color: '#8a96aa', fontSize: '14px', marginBottom: '30px' }}>
              O teu plano determina quantos downloads podes fazer por mês.
            </p>
            <div style={{ padding: '30px', background: '#1e293b', borderRadius: '20px', border: '1px solid #334155', marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <div>
                  <h3 style={{ margin: 0, color: '#f1f5f9', textTransform: 'capitalize' }}>{perfil?.prod_planos?.nome ?? perfil?.plano ?? 'Gratuito'}</h3>
                  <p style={{ margin: '4px 0 0', color: '#8a96aa', fontSize: '13px' }}>Plano atual</p>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  {perfil?.plano && perfil.plano !== 'gratuito' && (
                    <button
                      onClick={async () => {
                        const res = await fetch('/api/stripe/portal', { method: 'POST' });
                        const json = await res.json();
                        if (res.ok && json.url) window.location.href = json.url;
                        else alert(json.error || 'Sem subscrição para gerir.');
                      }}
                      style={{ padding: '10px 20px', borderRadius: '10px', background: 'transparent', color: '#94a3b8', fontWeight: 700, fontSize: '13px', border: '1px solid #334155', cursor: 'pointer', fontFamily: 'inherit' }}
                    >
                      Gerir / Cancelar
                    </button>
                  )}
                  <a href="/pricing" style={{ padding: '10px 20px', borderRadius: '10px', background: '#2563eb', color: 'white', fontWeight: 700, fontSize: '13px', textDecoration: 'none' }}>
                    Fazer upgrade
                  </a>
                </div>
              </div>
              {/* Barra de progresso de downloads */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', color: '#94a3b8' }}>
                  <span>Downloads este mês</span>
                  <span style={{ color: downloadsRestantes === 0 ? '#f87171' : '#34d399', fontWeight: 700 }}>
                    {perfil?.downloads_mes ?? 0} / {perfil?.downloads_limite ?? 3}
                  </span>
                </div>
                <div style={{ height: '8px', background: '#0f172a', borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{
                    height: '100%', borderRadius: '4px', transition: 'width 0.3s',
                    background: downloadsRestantes === 0 ? '#f87171' : '#3b82f6',
                    width: `${Math.min(100, ((perfil?.downloads_mes ?? 0) / (perfil?.downloads_limite ?? 3)) * 100)}%`
                  }} />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ABA FICHEIROS STL */}
        {activeTab === 'projetos' && (
          <div style={{ maxWidth: '900px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '8px' }}>📂 Meus Ficheiros STL</h1>
            <p style={{ color: '#8a96aa', fontSize: '14px', marginBottom: '30px' }}>Cada download fica guardado aqui durante 30 dias.</p>
            {assets.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '80px 0' }}>
                <div style={{ fontSize: '50px', marginBottom: '20px' }}>📁</div>
                <h3 style={{ color: '#94a3b8', marginBottom: '10px' }}>Ainda não tens ficheiros guardados.</h3>
                <p style={{ color: '#8a96aa', fontSize: '14px' }}>Os teus downloads STL aparecerão aqui automaticamente.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {assets.map((asset) => (
                  <div key={asset.id} style={{ background: '#1e293b', borderRadius: '16px', border: '1px solid #334155', padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: '#0f172a', border: '1px solid #334155', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', flexShrink: 0 }}>
                        {asset.stl_url?.endsWith('.zip') ? '🗜️' : '🧊'}
                      </div>
                      <div>
                        <p style={{ margin: 0, fontWeight: 700, color: '#f1f5f9', fontSize: '15px' }}>{asset.nome_personalizado || asset.design_id}</p>
                        <p style={{ margin: '4px 0 0', color: '#8a96aa', fontSize: '12px' }}>
                          {asset.stl_url?.endsWith('.zip') ? 'ZIP' : 'STL'} · {new Date(asset.last_rendered_at).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </p>
                      </div>
                    </div>
                    <a href={asset.stl_url} download target="_blank" rel="noopener noreferrer"
                      style={{ padding: '10px 18px', borderRadius: '10px', background: '#0f172a', border: '1px solid #334155', color: '#94a3b8', fontSize: '13px', fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      ⬇️ Descarregar
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ABA ENCOMENDAS */}
        {activeTab === 'encomendas' && (
          <div style={{ maxWidth: 800 }}>
            <h1 style={{ fontSize: 24, fontWeight: 'bold', marginBottom: 8 }}>📦 As minhas encomendas</h1>
            <p style={{ color: '#94a3b8', marginBottom: 24, fontSize: 14 }}>
              Compras feitas na loja e o respetivo estado de envio.
            </p>

            {encomendas.length === 0 ? (
              <div style={{ background: '#1e293b', borderRadius: 16, padding: 40, textAlign: 'center', color: '#8a96aa' }}>
                Ainda não tens encomendas.
              </div>
            ) : encomendas.map(enc => {
              const badge = ESTADO_ENCOMENDA[enc.estado] ?? { label: enc.estado, cor: '#94a3b8' };
              return (
                <div key={enc.id} style={{ background: '#1e293b', borderRadius: 16, padding: 24, marginBottom: 16, border: '1px solid #334155' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 12 }}>
                    <div>
                      <p style={{ margin: '0 0 4px', fontWeight: 700, fontSize: 16, color: '#f1f5f9' }}>Encomenda #{enc.numero}</p>
                      <p style={{ margin: 0, fontSize: 12, color: '#8a96aa' }}>{new Date(enc.created_at).toLocaleString('pt-PT')}</p>
                    </div>
                    <span style={{ padding: '4px 12px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: `${badge.cor}22`, color: badge.cor }}>
                      {badge.label}
                    </span>
                  </div>
                  <p style={{ margin: '0 0 8px', fontSize: 14, color: '#cbd5e1' }}>
                    Total: <strong>{(enc.total_cents / 100).toFixed(2)} €</strong>
                    {enc.prazo_pagamento && enc.prazo_pagamento !== 'pronto' && (
                      <span style={{ color: '#94a3b8' }}>
                        {' · '}Pagamento a {enc.prazo_pagamento} dias
                        {enc.data_vencimento && ` (vence a ${new Date(enc.data_vencimento).toLocaleDateString('pt-PT')})`}
                      </span>
                    )}
                  </p>
                  {enc.codigo_rastreio && (
                    <div style={{ background: '#0f172a', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#94a3b8' }}>
                      {enc.transportadora && <span>{enc.transportadora} · </span>}
                      Código de rastreio: <strong style={{ color: '#f1f5f9' }}>{enc.codigo_rastreio}</strong>
                      {enc.url_rastreio && (
                        <a href={enc.url_rastreio} target="_blank" rel="noopener noreferrer" style={{ marginLeft: 10, color: '#60a5fa', fontWeight: 700, textDecoration: 'none' }}>
                          Acompanhar entrega →
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ABA REPARAÇÕES */}
        {activeTab === 'reparacoes' && (
          <div style={{ maxWidth: 800 }}>
            <h1 style={{ fontSize: 24, fontWeight: 'bold', marginBottom: 8 }}>🔧 As minhas reparações</h1>
            <p style={{ color: '#94a3b8', marginBottom: 24, fontSize: 14 }}>
              Pedidos de reparação de eletrónica (PPtronica) e o respetivo estado.
            </p>

            {reparacoes.length === 0 ? (
              <div style={{ background: '#1e293b', borderRadius: 16, padding: 40, textAlign: 'center', color: '#8a96aa' }}>
                Ainda não tens pedidos de reparação.
              </div>
            ) : reparacoes.map(rep => {
              const badge = ESTADO_REPARACAO[rep.estado] ?? { label: rep.estado, cor: '#94a3b8' };
              return (
                <div key={rep.id} style={{ background: '#1e293b', borderRadius: 16, padding: 24, marginBottom: 16, border: '1px solid #334155' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 12 }}>
                    <div>
                      {rep.referencia && <p style={{ margin: '0 0 2px', fontFamily: 'monospace', fontSize: 12, color: '#93c5fd', fontWeight: 700 }}>{rep.referencia}</p>}
                      <p style={{ margin: '0 0 4px', fontWeight: 700, fontSize: 16, color: '#f1f5f9' }}>{rep.equipamento || 'Equipamento'}</p>
                      {(rep.aparelho_marca || rep.aparelho_modelo || rep.aparelho_numero_serie) && (
                        <p style={{ margin: '0 0 4px', fontSize: 13, color: '#cbd5e1' }}>
                          {[rep.aparelho_marca, rep.aparelho_modelo].filter(Boolean).join(' ')}
                          {rep.aparelho_numero_serie && <span style={{ marginLeft: 8, fontFamily: 'monospace', fontSize: 12, color: '#8a96aa' }}>S/N {rep.aparelho_numero_serie}</span>}
                        </p>
                      )}
                      {!!rep.aparelho_acessorios?.length && (
                        <p style={{ margin: '0 0 4px', fontSize: 12, color: '#8a96aa' }}>Entregue com: {rep.aparelho_acessorios.join(', ')}</p>
                      )}
                      <p style={{ margin: 0, fontSize: 12, color: '#8a96aa' }}>{new Date(rep.created_at).toLocaleString('pt-PT')}</p>
                    </div>
                    <span style={{ padding: '4px 12px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: `${badge.cor}22`, color: badge.cor }}>
                      {badge.label}
                    </span>
                  </div>
                  {rep.problema_descricao && (
                    <div style={{ background: '#0f172a', borderRadius: 8, padding: '10px 14px', marginBottom: 12 }}>
                      <p style={{ margin: 0, fontSize: 13, color: '#94a3b8', whiteSpace: 'pre-wrap' }}>{rep.problema_descricao}</p>
                    </div>
                  )}
                  {rep.estado === 'orcamento_enviado' && (
                    <div>
                      <p style={{ margin: '0 0 10px', fontSize: 14, color: '#cbd5e1' }}>
                        Orçamento: <strong>{rep.preco_estimado != null ? `${Number(rep.preco_estimado).toFixed(2)} €` : 'N/D'}</strong>
                        {rep.prazo_entrega_dias != null && <span style={{ color: '#8a96aa' }}> · prazo ~{rep.prazo_entrega_dias} dias</span>}
                      </p>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button
                          onClick={() => responderOrcamento(rep.id, 'aceitar')}
                          disabled={respondendo === rep.id}
                          style={{ padding: '10px 18px', borderRadius: 10, background: '#16a34a', color: 'white', border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                          {respondendo === rep.id ? '…' : 'Aceitar'}
                        </button>
                        <button
                          onClick={() => responderOrcamento(rep.id, 'recusar')}
                          disabled={respondendo === rep.id}
                          style={{ padding: '10px 18px', borderRadius: 10, background: 'transparent', color: '#f87171', border: '1px solid #451a1a', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                          Recusar
                        </button>
                      </div>
                    </div>
                  )}
                  {(notasRep[rep.id]?.length ?? 0) > 0 && (
                    <div style={{ marginTop: 16, borderTop: '1px solid #334155', paddingTop: 14 }}>
                      <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>📋 Registo da reparação</p>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {notasRep[rep.id].map(n => (
                          <div key={n.id} style={{ borderLeft: '3px solid #3b82f6', paddingLeft: 12 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
                              {new Date(n.criado_em).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                            </div>
                            {n.texto && <div style={{ marginTop: 4, fontSize: 14, color: '#e2e8f0', whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{n.texto}</div>}
                            {n.anexos.length > 0 && (
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                                {n.anexos.map((a, k) => a.tipo.startsWith('image/') && a.url ? (
                                  <a key={k} href={a.url} target="_blank" rel="noreferrer" title={a.nome}>
                                    <img src={a.url} alt={a.nome} style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 8, border: '1px solid #334155' }} />
                                  </a>
                                ) : (
                                  <a key={k} href={a.url ?? undefined} target="_blank" rel="noreferrer"
                                    style={{ fontSize: 12, color: '#93c5fd', padding: '6px 10px', border: '1px solid #334155', borderRadius: 8, textDecoration: 'none' }}>
                                    📎 {a.nome}
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ABA SUPORTE */}
        {activeTab === 'suporte' && (
          <div style={{ maxWidth: 800 }}>
            <h1 style={{ fontSize: 24, fontWeight: 'bold', marginBottom: 8 }}>🎫 Os meus pedidos de suporte</h1>
            <p style={{ color: '#94a3b8', marginBottom: 24, fontSize: 14 }}>
              Para abrir um novo pedido clica no ícone <strong>🛟</strong> na barra de navegação.
            </p>

            {tickets.length === 0 ? (
              <div style={{ background: '#1e293b', borderRadius: 16, padding: 40, textAlign: 'center', color: '#8a96aa' }}>
                Ainda não tens pedidos de suporte.
              </div>
            ) : tickets.map(t => (
              <div key={t.id} style={{ background: '#1e293b', borderRadius: 16, padding: 24, marginBottom: 16, border: '1px solid #334155' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 12 }}>
                  <div>
                    <p style={{ margin: '0 0 4px', fontWeight: 700, fontSize: 16, color: '#f1f5f9' }}>{t.assunto}</p>
                    <p style={{ margin: 0, fontSize: 12, color: '#8a96aa' }}>{new Date(t.created_at).toLocaleString('pt-PT')}</p>
                  </div>
                  <span style={{
                    padding: '4px 12px', borderRadius: 20, fontSize: 11, fontWeight: 700,
                    background: t.status === 'aberto' ? '#14532d' : '#1e293b',
                    color: t.status === 'aberto' ? '#86efac' : '#64748b',
                  }}>{t.status === 'aberto' ? 'Aberto' : 'Resolvido'}</span>
                </div>

                {t.mensagem && (
                  <div style={{ background: '#0f172a', borderRadius: 8, padding: '10px 14px', marginBottom: 12 }}>
                    <p style={{ margin: '0 0 4px', fontSize: 11, color: '#8a96aa', textTransform: 'uppercase' }}>A tua mensagem</p>
                    <p style={{ margin: 0, fontSize: 13, color: '#94a3b8', whiteSpace: 'pre-wrap' }}>{t.mensagem}</p>
                  </div>
                )}

                {t.resposta ? (
                  <>
                    <div style={{ background: '#0f2a1a', border: '1px solid #166534', borderRadius: 8, padding: '10px 14px', marginBottom: 12 }}>
                      <p style={{ margin: '0 0 4px', fontSize: 11, color: '#86efac', textTransform: 'uppercase' }}>
                        Resposta PP3D — {t.respondido_em ? new Date(t.respondido_em).toLocaleString('pt-PT') : ''}
                      </p>
                      <p style={{ margin: 0, fontSize: 14, color: '#d1fae5', whiteSpace: 'pre-wrap' }}>{t.resposta}</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 12, color: '#8a96aa' }}>A resposta foi útil?</span>
                      <StarRating
                        value={t.avaliacao ?? 0}
                        onChange={v => avaliarTicket(t.id, v)}
                        size={20}
                        readonly={!!t.avaliacao}
                      />
                      {t.avaliacao && <span style={{ fontSize: 12, color: '#f59e0b' }}>Obrigado!</span>}
                    </div>
                  </>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: '#8a96aa', fontStyle: 'italic' }}>
                    A aguardar resposta…
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

      </main>
    </div>
    </>
  );
}

function StatCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{ padding: '24px', background: '#1e293b', borderRadius: '16px', border: '1px solid #334155' }}>
      <p style={{ color: '#94a3b8', fontSize: '11px', margin: '0 0 6px', textTransform: 'uppercase', letterSpacing: '1px' }}>{label}</p>
      <h3 style={{ fontSize: '24px', color, margin: 0, fontWeight: 900 }}>{value}</h3>
    </div>
  );
}
