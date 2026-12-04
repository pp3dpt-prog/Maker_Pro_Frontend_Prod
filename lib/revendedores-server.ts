// Encomendas de Parceiros/Revendedores — acesso à base de dados (só servidor).
import { createClient as createAdmin, type SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import type { CodigoParceiro, PortesParceiro, Prazo } from '@/lib/revendedores';
import { PRAZOS } from '@/lib/revendedores';

export type Revendedor = {
  user_id: string;
  email: string;
  nome_loja: string | null;
  desconto_percent: number;
  pagamentos: Prazo[];
  morada: { nome?: string; morada?: string; codigo_postal?: string; cidade?: string; telefone?: string } | null;
  nif: string | null;
};

export type ProdutoCatalogo = {
  id: string;
  codigo: string;
  nome: string;
  slug: string;
  descricao: string | null;
  pvp_cents: number;
  preco_parceiro_cents: number | null; // fixo; null = PVP − desconto %
  imagem: string | null;
  exclusivo: boolean;
  permite_personalizar: boolean;
  textos_por_unidade: boolean;     // o parceiro indica um texto por unidade (ex.: nome)
  texto_label: string;
  texto_max: number | null;
  stock: number | null;
  sob_encomenda: boolean;
  variantes: { id: string; label: string; pvp_cents: number; cor_hex: string | null }[];
};

export function adminDb() {
  return createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

/** Revendedor autenticado e ativo, com as condições que o admin definiu. */
export async function contextoRevendedor(): Promise<
  { ok: true; admin: SupabaseClient; rev: Revendedor } | { ok: false; status: number; error: string }
> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401, error: 'Não autenticado.' };

  const admin = adminDb();
  const [{ data: perfil }, { data: cond }] = await Promise.all([
    admin.from('prod_perfis').select('tipo_utilizador').eq('id', user.id).maybeSingle(),
    admin.from('prod_revendedores').select('*').eq('user_id', user.id).maybeSingle(),
  ]);
  if (perfil?.tipo_utilizador !== 'revendedor') return { ok: false, status: 403, error: 'Só disponível para contas de parceiro.' };
  if (!cond || !cond.ativo) {
    return { ok: false, status: 403, error: 'A tua conta de parceiro ainda está a ser configurada pela pp3d. Assim que estiver pronta podes fazer encomendas aqui.' };
  }
  const pagamentos = ((cond.pagamentos ?? []) as string[]).filter((p): p is Prazo => (PRAZOS as readonly string[]).includes(p));
  return {
    ok: true,
    admin,
    rev: {
      user_id: user.id,
      email: user.email ?? '',
      nome_loja: cond.nome_loja,
      desconto_percent: Number(cond.desconto_percent) || 0,
      pagamentos: pagamentos.length ? pagamentos : ['pronto'],
      morada: cond.morada ?? null,
      nif: cond.nif ?? null,
    },
  };
}

export async function portesParceiro(admin: SupabaseClient): Promise<PortesParceiro> {
  const { data: cfg } = await admin.from('prod_loja_config')
    .select('portes_cents, parceiros_portes_cents, parceiros_portes_gratis_acima_cents').eq('id', 1).maybeSingle();
  return {
    portes_cents: cfg?.parceiros_portes_cents ?? cfg?.portes_cents ?? 0,
    gratis_acima_cents: cfg?.parceiros_portes_gratis_acima_cents ?? 5000,
  };
}

/** Produtos que este parceiro pode encomendar: os da loja marcados para parceiros + os exclusivos dele. */
export async function catalogoParceiro(admin: SupabaseClient, userId: string): Promise<ProdutoCatalogo[]> {
  const { data, error } = await admin.from('prod_loja_produtos')
    .select('id, codigo, slug, nome, descricao, preco_cents, preco_parceiro_cents, estado, stock, sob_encomenda, permite_personalizar, textos_por_unidade, texto_label, texto_max, parceiros, parceiro_exclusivo_id, prod_loja_imagens(url, ordem), prod_loja_variantes(id, cor, cor_secundaria, cor_terciaria, tamanho, preco_cents, ativo, ordem, cor_hex)')
    .in('estado', ['ativo', 'parceiro'])
    .or(`and(parceiros.eq.true,parceiro_exclusivo_id.is.null),parceiro_exclusivo_id.eq.${userId}`)
    .order('nome');
  if (error) { console.error('[revendedores] catálogo:', error); return []; }

  return (data ?? []).map((p: any) => {
    const imgs = [...(p.prod_loja_imagens ?? [])].sort((a: any, b: any) => (a.ordem ?? 0) - (b.ordem ?? 0));
    const vars = [...(p.prod_loja_variantes ?? [])]
      .filter((v: any) => v.ativo !== false)
      .sort((a: any, b: any) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .map((v: any) => ({
        id: v.id,
        label: [v.cor, v.cor_secundaria, v.cor_terciaria, v.tamanho].filter(Boolean).join(' / ') || 'Variante',
        pvp_cents: v.preco_cents ?? p.preco_cents,
        cor_hex: v.cor_hex ?? null,
      }));
    return {
      id: p.id,
      codigo: (p.codigo || p.slug || '').toUpperCase(),
      nome: p.nome,
      slug: p.slug,
      descricao: p.descricao,
      pvp_cents: p.preco_cents ?? 0,
      preco_parceiro_cents: p.preco_parceiro_cents ?? null,
      imagem: imgs[0]?.url ?? null,
      exclusivo: p.parceiro_exclusivo_id === userId,
      permite_personalizar: !!p.permite_personalizar,
      textos_por_unidade: !!p.textos_por_unidade,
      texto_label: p.texto_label || 'Nome',
      texto_max: p.texto_max ?? null,
      stock: p.stock,
      sob_encomenda: !!p.sob_encomenda,
      variantes: vars,
    };
  });
}

/** Código de campanha válido para este parceiro (ou null). Não consome usos. */
export async function validarCodigo(admin: SupabaseClient, codigo: string, userId: string)
  : Promise<(CodigoParceiro & { id: string }) | null> {
  const c = codigo.trim().toUpperCase();
  if (!c) return null;
  const { data } = await admin.from('prod_parceiros_codigos').select('*').eq('codigo', c).maybeSingle(); // os códigos são guardados em maiúsculas
  if (!data || !data.ativo) return null;
  const agora = Date.now();
  if (data.inicio && new Date(data.inicio).getTime() > agora) return null;
  if (data.fim && new Date(data.fim).getTime() < agora) return null;
  if (data.max_usos != null && data.usos >= data.max_usos) return null;
  if ((data.parceiro_ids ?? []).length && !data.parceiro_ids.includes(userId)) return null;
  return {
    id: data.id,
    codigo: data.codigo.toUpperCase(),
    descricao: data.descricao,
    tipo: data.tipo,
    valor: data.valor,
    ambito: data.ambito,
    produto_ids: data.produto_ids ?? [],
  };
}

/** Sessão Stripe de pronto pagamento para uma encomenda de parceiro (o webhook 'loja' confirma). */
export async function sessaoPagamentoParceiro(opts: {
  encomendaId: string; email: string; userId: string; nome: string; nif: string | null; codigo: string | null;
  itens: { nome: string; unit_cents: number; quantidade: number }[]; portes_cents: number;
}): Promise<{ id: string; url: string | null }> {
  const Stripe = (await import('stripe')).default;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://pp3d.pt';
  const line_items = opts.itens.filter(i => i.unit_cents > 0).map(i => ({
    price_data: { currency: 'eur', unit_amount: i.unit_cents, product_data: { name: i.nome } },
    quantity: i.quantidade,
  }));
  if (opts.portes_cents > 0) {
    line_items.push({ price_data: { currency: 'eur', unit_amount: opts.portes_cents, product_data: { name: 'Portes de envio' } }, quantity: 1 });
  }
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items,
    customer_email: opts.email,
    client_reference_id: opts.userId,
    metadata: { tipo: 'loja', encomenda_id: opts.encomendaId, user_id: opts.userId, nome_completo: opts.nome, nif: opts.nif || '', codigo: opts.codigo || '' },
    success_url: `${siteUrl}/checkout-loja/sucesso?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/dashboard?tab=parceiro`,
    locale: 'pt',
  });
  return { id: session.id, url: session.url };
}
