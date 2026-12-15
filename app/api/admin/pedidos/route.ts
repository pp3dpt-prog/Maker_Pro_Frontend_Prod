// Criar um pedido / registo à mão (admin): reparação ou encomenda, do zero ou a partir de outro pedido.
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdmin } from '@supabase/supabase-js';

const TIPOS = ['reparacao', 'encomenda'];

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!(adminEmail && user.email === adminEmail)) {
    const { data } = await admin.from('prod_perfis').select('role').eq('id', user.id).maybeSingle();
    if (data?.role !== 'admin') return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const b = await req.json().catch(() => ({}));
  const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const tipo = TIPOS.includes(b.tipo) ? b.tipo : 'reparacao';

  // A partir de outro pedido: copia o cliente (e o equipamento/descrição, se não vierem preenchidos)
  let origem: any = null;
  if (b.origem_id) {
    const { data } = await admin.from('prod_pedidos_orcamento').select('*').eq('id', b.origem_id).maybeSingle();
    if (!data) return NextResponse.json({ error: 'Pedido de origem não encontrado.' }, { status: 404 });
    origem = data;
  }

  const nome = txt(b.contacto_nome) ?? origem?.contacto_nome;
  const email = txt(b.contacto_email) ?? origem?.contacto_email ?? '';
  const telefone = txt(b.contacto_telefone) ?? origem?.contacto_telefone ?? '';
  if (!nome) return NextResponse.json({ error: 'Indica o nome do cliente.' }, { status: 400 });
  if (email && !/\S+@\S+\.\S+/.test(email)) return NextResponse.json({ error: 'Email inválido.' }, { status: 400 });

  const equipamento = txt(b.equipamento) ?? origem?.equipamento ?? origem?.design_nome ?? null;
  if (tipo === 'reparacao' && !equipamento) return NextResponse.json({ error: 'Indica o equipamento.' }, { status: 400 });
  const preco = b.preco_estimado === '' || b.preco_estimado == null ? null : Number(b.preco_estimado);

  // Conta do cliente: a do pedido de origem, senão a conta com o mesmo email (para aparecer no dashboard dele)
  let userId: string = origem?.user_id ?? '';
  // Conta escolhida à mão no formulário (procurar cliente)
  if (b.conta_id) {
    const { data: perfil } = await admin.from('prod_perfis').select('id, role').eq('id', String(b.conta_id)).maybeSingle();
    if (!perfil || perfil.role === 'admin') return NextResponse.json({ error: 'Conta de cliente não encontrada.' }, { status: 404 });
    userId = perfil.id;
  }
  if (!userId && email) {
    const { data: perfil } = await admin.from('prod_perfis').select('id').ilike('email', email).limit(1).maybeSingle();
    if (perfil?.id) userId = perfil.id;
  }
  const semConta = !userId;

  const { data: novo, error } = await admin.from('prod_pedidos_orcamento').insert({
    // Sem conta do cliente, fica na conta do admin (não aparece em nenhum dashboard de cliente)
    user_id: userId || user.id,
    tipo_pedido: tipo,
    equipamento: tipo === 'reparacao' ? equipamento : null,
    aparelho_marca: txt(b.aparelho_marca) ?? origem?.aparelho_marca ?? null,
    aparelho_modelo: txt(b.aparelho_modelo) ?? origem?.aparelho_modelo ?? null,
    aparelho_numero_serie: txt(b.aparelho_numero_serie) ?? origem?.aparelho_numero_serie ?? null,
    aparelho_acessorios: Array.isArray(b.aparelho_acessorios)
      ? [...new Set((b.aparelho_acessorios as unknown[]).map(a => txt(a)).filter((a): a is string => !!a))].slice(0, 40)
      : (origem?.aparelho_acessorios ?? []),
    design_nome: tipo === 'encomenda' ? (txt(b.design_nome) ?? equipamento) : null,
    problema_descricao: txt(b.problema_descricao) ?? origem?.problema_descricao ?? null,
    contacto_nome: nome,
    contacto_email: email,
    contacto_telefone: telefone,
    empresa: txt(b.empresa) ?? origem?.empresa ?? null,
    morada_envio: txt(b.morada) ?? origem?.morada_envio ?? null,
    morada_faturacao: txt(b.morada) ?? origem?.morada_faturacao ?? null,
    notas: txt(b.notas),
    estado: txt(b.estado) ?? 'pendente_orcamento',
    preco_estimado: Number.isFinite(preco) ? preco : null,
  }).select('id').single();
  if (error || !novo) return NextResponse.json({ error: error?.message ?? 'Erro ao criar o registo.' }, { status: 500 });
  // Apontamentos técnicos: tabela só do admin (os clientes leem as linhas dos seus pedidos)
  const apont = txt(b.apontamentos);
  if (apont) await admin.from('prod_pedidos_apontamentos').insert({ pedido_id: novo.id, texto: apont });

  // Liga os dois pedidos na cronologia de notas
  const { data: refs } = await admin.from('prod_pedidos_orcamento').select('id, referencia').in('id', [novo.id, origem?.id].filter(Boolean) as string[]);
  const curto = (id: string) => refs?.find(r => r.id === id)?.referencia ?? id.slice(0, 8).toUpperCase();
  const notas = [{ pedido_id: novo.id, texto: origem ? `Registo criado a partir do pedido ${curto(origem.id)}.` : 'Registo criado manualmente.' }];
  if (origem) notas.push({ pedido_id: origem.id, texto: `Criado o registo de ${tipo === 'reparacao' ? 'reparação' : 'encomenda'} ${curto(novo.id)}.` });
  await admin.from('prod_orcamento_notas').insert(notas);

  return NextResponse.json({ ok: true, id: novo.id, semConta });
}
