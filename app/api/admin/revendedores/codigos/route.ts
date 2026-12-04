// Admin: códigos / campanhas exclusivas para Parceiros (pedido inteiro ou só certos produtos).
//   GET → { codigos, produtos }   POST → cria/edita   DELETE ?id= → apaga
import { NextResponse } from 'next/server';
import { assertAdmin } from '@/lib/assertAdmin';
import { adminDb } from '@/lib/revendedores-server';

export async function GET() {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const admin = adminDb();
  const [{ data: codigos, error }, { data: produtos }] = await Promise.all([
    admin.from('prod_parceiros_codigos').select('*').order('created_at', { ascending: false }),
    admin.from('prod_loja_produtos').select('id, nome, codigo, slug, parceiros, parceiro_exclusivo_id')
      .in('estado', ['ativo', 'parceiro']).order('nome'),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ codigos: codigos ?? [], produtos: produtos ?? [] });
}

export async function POST(request: Request) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const b = await request.json().catch(() => ({}));

  const codigo = String(b.codigo ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9_-]{3,40}$/.test(codigo)) return NextResponse.json({ error: 'Código com 3–40 letras, números, - ou _.' }, { status: 400 });
  const tipo = b.tipo === 'valor' ? 'valor' : 'percent';
  const valor = Math.round(Number(b.valor));
  if (!Number.isFinite(valor) || valor <= 0 || (tipo === 'percent' && valor > 100)) {
    return NextResponse.json({ error: tipo === 'percent' ? 'Percentagem entre 1 e 100.' : 'Valor inválido.' }, { status: 400 });
  }
  const ambito = b.ambito === 'produto' ? 'produto' : 'pedido';
  const produto_ids: string[] = Array.isArray(b.produto_ids) ? b.produto_ids : [];
  if (ambito === 'produto' && !produto_ids.length) return NextResponse.json({ error: 'Escolhe os produtos a que o código se aplica.' }, { status: 400 });

  const row = {
    codigo,
    descricao: b.descricao?.trim() || null,
    tipo, valor, ambito,
    produto_ids: ambito === 'produto' ? produto_ids : [],
    parceiro_ids: Array.isArray(b.parceiro_ids) ? b.parceiro_ids : [],
    inicio: b.inicio || null,
    fim: b.fim || null,
    max_usos: b.max_usos === '' || b.max_usos == null ? null : Math.max(1, Math.round(Number(b.max_usos))),
    ativo: b.ativo !== false,
  };
  const admin = adminDb();
  const { error } = b.id
    ? await admin.from('prod_parceiros_codigos').update(row).eq('id', b.id)
    : await admin.from('prod_parceiros_codigos').insert(row);
  if (error) {
    return NextResponse.json({ error: error.code === '23505' ? 'Já existe um código com esse nome.' : error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Falta o id.' }, { status: 400 });
  const { error } = await adminDb().from('prod_parceiros_codigos').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
