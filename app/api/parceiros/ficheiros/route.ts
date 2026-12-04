// Ficheiros partilhados com Parceiros/Revendedores.
//   GET    ?parceiro_id=…           → lista (parceiro: os seus + os enviados a todos; admin: tudo ou filtrado)
//   POST   { acao: 'preparar', nome, tamanho, parceiro_id? }  → URL de upload assinado (o browser envia direto ao Storage)
//   POST   { acao: 'confirmar', path, nome, tamanho, tipo_mime, descricao?, parceiro_id? } → regista o ficheiro
//   DELETE ?id=…                    → apaga (quem enviou, ou o admin)
// Os ficheiros passam direto do browser para o Supabase para não bater no limite de ~4,5 MB da Vercel.
import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import {
  BUCKET_PARCEIROS, MAX_BYTES_PARCEIROS, EXTENSOES_PARCEIROS,
  contextoParceiro, extensaoDe, nomeSeguro,
} from '@/lib/parceirosFicheiros';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const ctx = await contextoParceiro();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });

  const filtro = new URL(request.url).searchParams.get('parceiro_id');
  let q = ctx.admin.from('prod_parceiros_ficheiros')
    .select('id, parceiro_id, enviado_por, origem, nome, descricao, tamanho, tipo_mime, created_at')
    .order('created_at', { ascending: false })
    .limit(500);

  if (ctx.isAdmin) {
    if (filtro === 'todos') q = q.is('parceiro_id', null);
    else if (filtro && UUID_RE.test(filtro)) q = q.or(`parceiro_id.eq.${filtro},parceiro_id.is.null`);
  } else {
    q = q.or(`parceiro_id.eq.${ctx.userId},parceiro_id.is.null`);
  }

  const { data, error } = await q;
  if (error) {
    console.error('[parceiros/ficheiros GET]', error);
    return NextResponse.json({ error: 'Não foi possível carregar os ficheiros.' }, { status: 500 });
  }
  // O admin recebe também a lista de parceiros (para escolher destinatário / filtrar)
  let parceiros: { id: string; email: string }[] = [];
  if (ctx.isAdmin) {
    const { data: ps } = await ctx.admin.from('prod_perfis').select('id, email')
      .eq('tipo_utilizador', 'revendedor').order('email');
    parceiros = (ps ?? []) as { id: string; email: string }[];
  }
  return NextResponse.json({ ficheiros: data ?? [], isAdmin: ctx.isAdmin, userId: ctx.userId, parceiros });
}

export async function POST(request: Request) {
  const ctx = await contextoParceiro();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });

  const body = await request.json().catch(() => ({}));
  const nome = String(body.nome ?? '').trim().slice(0, 200);
  const tamanho = Number(body.tamanho);

  // Destinatário: o parceiro envia sempre para a sua própria pasta; o admin escolhe (null = todos)
  let parceiroId: string | null;
  if (ctx.isAdmin && !ctx.isParceiro) {
    parceiroId = body.parceiro_id && UUID_RE.test(body.parceiro_id) ? body.parceiro_id : null;
    if (parceiroId) {
      const { data: p } = await ctx.admin.from('prod_perfis').select('tipo_utilizador').eq('id', parceiroId).maybeSingle();
      if (p?.tipo_utilizador !== 'revendedor') return NextResponse.json({ error: 'Esse utilizador não é parceiro.' }, { status: 400 });
    }
  } else {
    parceiroId = ctx.userId;
  }
  const origem = ctx.isAdmin && !ctx.isParceiro ? 'admin' : 'parceiro';

  if (!nome) return NextResponse.json({ error: 'Falta o nome do ficheiro.' }, { status: 400 });
  if (!EXTENSOES_PARCEIROS.includes(extensaoDe(nome))) {
    return NextResponse.json({ error: `Tipo de ficheiro não aceite (.${extensaoDe(nome) || '?'}).` }, { status: 400 });
  }
  if (!Number.isFinite(tamanho) || tamanho <= 0) return NextResponse.json({ error: 'Ficheiro vazio.' }, { status: 400 });
  if (tamanho > MAX_BYTES_PARCEIROS) {
    return NextResponse.json({ error: `O ficheiro tem ${(tamanho / 1048576).toFixed(0)} MB; o máximo é 50 MB.` }, { status: 400 });
  }

  const pasta = parceiroId ?? 'todos';

  if (body.acao === 'preparar') {
    const path = `${pasta}/${randomUUID()}-${nomeSeguro(nome)}`;
    const { data, error } = await ctx.admin.storage.from(BUCKET_PARCEIROS).createSignedUploadUrl(path);
    if (error || !data) {
      console.error('[parceiros/ficheiros preparar]', error);
      return NextResponse.json({ error: 'Não foi possível preparar o envio.' }, { status: 500 });
    }
    return NextResponse.json({ bucket: BUCKET_PARCEIROS, path, token: data.token });
  }

  if (body.acao === 'confirmar') {
    const path = String(body.path ?? '');
    // O caminho tem de pertencer à pasta do destinatário (impede registar ficheiros de outros)
    if (!path.startsWith(`${pasta}/`) || path.includes('..')) {
      return NextResponse.json({ error: 'Caminho inválido.' }, { status: 400 });
    }
    const i = path.lastIndexOf('/');
    const { data: existe } = await ctx.admin.storage.from(BUCKET_PARCEIROS)
      .list(path.slice(0, i), { search: path.slice(i + 1), limit: 1 });
    if (!existe?.length) return NextResponse.json({ error: 'O ficheiro não chegou ao servidor. Tenta outra vez.' }, { status: 400 });

    const { data, error } = await ctx.admin.from('prod_parceiros_ficheiros').insert({
      parceiro_id: parceiroId,
      enviado_por: ctx.userId,
      origem,
      nome,
      descricao: body.descricao ? String(body.descricao).trim().slice(0, 500) : null,
      path,
      tamanho,
      tipo_mime: body.tipo_mime ? String(body.tipo_mime).slice(0, 100) : null,
    }).select('id, parceiro_id, enviado_por, origem, nome, descricao, tamanho, tipo_mime, created_at').single();
    if (error) {
      console.error('[parceiros/ficheiros confirmar]', error);
      return NextResponse.json({ error: 'Não foi possível guardar o ficheiro.' }, { status: 500 });
    }
    return NextResponse.json({ ficheiro: data });
  }

  return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
}

export async function DELETE(request: Request) {
  const ctx = await contextoParceiro();
  if (!ctx.ok) return NextResponse.json({ error: ctx.error }, { status: ctx.status });

  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Id inválido.' }, { status: 400 });

  const { data: f } = await ctx.admin.from('prod_parceiros_ficheiros').select('id, path, enviado_por').eq('id', id).maybeSingle();
  if (!f) return NextResponse.json({ error: 'Ficheiro não encontrado.' }, { status: 404 });
  if (!ctx.isAdmin && f.enviado_por !== ctx.userId) {
    return NextResponse.json({ error: 'Só podes apagar ficheiros que enviaste.' }, { status: 403 });
  }

  await ctx.admin.storage.from(BUCKET_PARCEIROS).remove([f.path]);
  const { error } = await ctx.admin.from('prod_parceiros_ficheiros').delete().eq('id', id);
  if (error) return NextResponse.json({ error: 'Não foi possível apagar.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
