// Admin: Parceiros/Revendedores — lista (contas com tipo 'revendedor' + condições) e
// guarda as condições de cada um (desconto %, prazos de pagamento, morada, NIF…) e os portes.
//   GET  → { revendedores, portes }
//   PUT  { user_id, nome_loja, desconto_percent, pagamentos, morada{usar}, contacto, faturacao{usar}, nif, notas, ativo } → upsert
//   POST { acao: 'portes', parceiros_portes_cents, parceiros_portes_gratis_acima_cents }
import { NextResponse } from 'next/server';
import { assertAdmin } from '@/lib/assertAdmin';
import { adminDb } from '@/lib/revendedores-server';
import { PRAZOS } from '@/lib/revendedores';

export async function GET() {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const admin = adminDb();
  const [{ data: perfis }, { data: conds }, { data: cfg }] = await Promise.all([
    admin.from('prod_perfis').select('id, email, created_at').eq('tipo_utilizador', 'revendedor').order('email'),
    admin.from('prod_revendedores').select('*'),
    admin.from('prod_loja_config').select('portes_cents, parceiros_portes_cents, parceiros_portes_gratis_acima_cents').eq('id', 1).maybeSingle(),
  ]);
  const porId = Object.fromEntries((conds ?? []).map((c: any) => [c.user_id, c]));
  const revendedores = (perfis ?? []).map((p: any) => ({ user_id: p.id, email: p.email, condicoes: porId[p.id] ?? null }));
  return NextResponse.json({ revendedores, portes: cfg ?? null });
}

export async function PUT(request: Request) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const b = await request.json().catch(() => ({}));
  const admin = adminDb();

  const { data: perfil } = await admin.from('prod_perfis').select('tipo_utilizador').eq('id', b.user_id).maybeSingle();
  if (perfil?.tipo_utilizador !== 'revendedor') return NextResponse.json({ error: 'Esta conta não é Parceiro/Revendedor.' }, { status: 400 });

  const desconto = Number(b.desconto_percent);
  if (!Number.isFinite(desconto) || desconto < 0 || desconto > 100) return NextResponse.json({ error: 'Desconto entre 0 e 100%.' }, { status: 400 });
  const pagamentos = (Array.isArray(b.pagamentos) ? b.pagamentos : []).filter((p: string) => (PRAZOS as readonly string[]).includes(p));
  if (!pagamentos.length) return NextResponse.json({ error: 'Escolhe pelo menos uma forma de pagamento.' }, { status: 400 });

  const ct = b.contacto ?? {};
  const fa = b.faturacao ?? {};
  const t = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const nomeLoja = t(b.nome_loja);
  const contacto = { nome: t(ct.nome), telefone: t(ct.telefone), email: t(ct.email), morada: t(ct.morada), codigo_postal: t(ct.codigo_postal), cidade: t(ct.cidade) };
  // Entrega: "igual à do contacto" guarda uma cópia, para continuar a pré-preencher o pedido do parceiro.
  const entregaUsa = b.morada?.usar === 'contacto' ? 'contacto' : 'propria';
  const m = entregaUsa === 'contacto'
    ? { nome: nomeLoja || contacto.nome, morada: contacto.morada, codigo_postal: contacto.codigo_postal, cidade: contacto.cidade, telefone: contacto.telefone }
    : (b.morada ?? {});
  const fatUsa = ['envio', 'contacto', 'outra'].includes(fa.usar) ? fa.usar : 'envio';
  const faturacao = fatUsa === 'outra'
    ? { usar: 'outra', nome: t(fa.nome), morada: t(fa.morada), codigo_postal: t(fa.codigo_postal), cidade: t(fa.cidade) }
    : { usar: fatUsa };
  const { error } = await admin.from('prod_revendedores').upsert({
    user_id: b.user_id,
    nome_loja: b.nome_loja?.trim() || null,
    desconto_percent: Math.round(desconto * 100) / 100,
    pagamentos: PRAZOS.filter(p => pagamentos.includes(p)),
    morada: { usar: entregaUsa, nome: m.nome ?? '', morada: m.morada ?? '', codigo_postal: m.codigo_postal ?? '', cidade: m.cidade ?? '', telefone: m.telefone ?? '' },
    contacto,
    faturacao,
    nif: b.nif?.trim() || null,
    notas: b.notas?.trim() || null,
    ativo: b.ativo !== false,
    updated_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const b = await request.json().catch(() => ({}));
  if (b.acao !== 'portes') return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
  const num = (v: unknown) => (v === null || v === '' || v === undefined ? null : Math.max(0, Math.round(Number(v))));
  const { error } = await adminDb().from('prod_loja_config').update({
    parceiros_portes_cents: num(b.parceiros_portes_cents),
    parceiros_portes_gratis_acima_cents: num(b.parceiros_portes_gratis_acima_cents),
  }).eq('id', 1);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
