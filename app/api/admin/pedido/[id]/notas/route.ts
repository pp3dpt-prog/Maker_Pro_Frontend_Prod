// Notas datadas de um pedido de orçamento (admin): criar com anexos, enviar ao cliente por email, apagar.
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { Resend } from 'resend';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { nomeSeguro } from '@/lib/parceirosFicheiros';
import { remetente, marcaDoPedido, temDominioProprio, emailAdmin } from '@/lib/remetentes';

export const maxDuration = 60;

const BUCKET = 'orcamentos_anexos';
const MAX_BYTES = 50 * 1024 * 1024;          // por ficheiro (limite do Storage)
const MAX_ANEXOS_EMAIL = 20 * 1024 * 1024;   // acima disto, o email leva links em vez de anexos

type Anexo = { path: string; nome: string; tipo: string; tamanho: number };

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

async function contexto() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { erro: NextResponse.json({ error: 'Não autenticado.' }, { status: 401 }) };
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!(adminEmail && user.email === adminEmail)) {
    const { data } = await admin.from('prod_perfis').select('role').eq('id', user.id).maybeSingle();
    if (data?.role !== 'admin') return { erro: NextResponse.json({ error: 'Acesso negado.' }, { status: 403 }) };
  }
  return { admin };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

async function comLinks(admin: Admin, notas: any[]) {
  const paths = notas.flatMap(n => (n.anexos ?? []).map((a: Anexo) => a.path));
  const urls: Record<string, string> = {};
  if (paths.length) {
    const { data } = await admin.storage.from(BUCKET).createSignedUrls(paths, 60 * 60);
    for (const d of data ?? []) if (d.path && d.signedUrl) urls[d.path] = d.signedUrl;
  }
  return notas.map(n => ({ ...n, anexos: (n.anexos ?? []).map((a: Anexo) => ({ ...a, url: urls[a.path] ?? null })) }));
}

async function enviarNota(admin: Admin, pedido: any, nota: any): Promise<{ ok: boolean; para?: string; aviso?: string; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: 'O envio de emails não está configurado (falta RESEND_API_KEY).' };
  if (!pedido.contacto_email) return { ok: false, error: 'O pedido não tem email de contacto.' };

  const { from, replyTo: responderA } = remetente(marcaDoPedido(pedido));
  // Sem domínio próprio verificado no Resend só é possível enviar para o email da conta (admin):
  // nesse caso vai para o admin com aviso para reencaminhar, como no envio do orçamento.
  const dominioProprio = temDominioProprio(from);
  const adminEmail = emailAdmin();
  const para = dominioProprio ? pedido.contacto_email : adminEmail;

  const anexos: Anexo[] = nota.anexos ?? [];
  const total = anexos.reduce((t, a) => t + (a.tamanho || 0), 0);
  const anexar = anexos.length > 0 && total <= MAX_ANEXOS_EMAIL;
  const attachments: { filename: string; content: Buffer }[] = [];
  let links = '';
  if (anexar) {
    for (const a of anexos) {
      const { data, error } = await admin.storage.from(BUCKET).download(a.path);
      if (error || !data) return { ok: false, error: `Não foi possível ler o anexo "${a.nome}".` };
      attachments.push({ filename: a.nome, content: Buffer.from(await data.arrayBuffer()) });
    }
  } else if (anexos.length) {
    const { data } = await admin.storage.from(BUCKET).createSignedUrls(anexos.map(a => a.path), 30 * 24 * 60 * 60);
    links = (data ?? []).map((d: { signedUrl: string | null }, i: number) => d.signedUrl
      ? `<li><a href="${escapeHtml(d.signedUrl)}" style="color:#60a5fa">${escapeHtml(anexos[i].nome)}</a></li>` : '').join('');
  }

  const titulo = [pedido.referencia, pedido.design_nome || pedido.equipamento || 'o teu pedido'].filter(Boolean).join(' · ');
  const aviso = dominioProprio ? '' : `
    <div style="background:#713f12;border-radius:10px;padding:14px 18px;margin-bottom:20px;color:#fde68a;font-size:13px">
      ⚠️ <strong>REENCAMINHAR</strong> para ${escapeHtml(pedido.contacto_email)} (${escapeHtml(pedido.contacto_nome ?? '')}) —
      o domínio pp3d.pt ainda não está verificado no Resend, por isso o email não pode ir direto ao cliente.
    </div>`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;background:#080c10;border-radius:16px;overflow:hidden">
      <div style="background:linear-gradient(135deg,#1d4ed8,#7c3aed);padding:28px 32px">
        <h1 style="margin:0;color:#fff;font-size:22px;font-weight:800">Atualização do teu pedido</h1>
        <p style="margin:6px 0 0;color:#dbeafe;font-size:14px">${escapeHtml(titulo)}</p>
      </div>
      <div style="padding:28px 32px">
        ${aviso}
        <p style="color:#94a3b8;font-size:15px;margin:0 0 16px">Olá <strong style="color:#f1f5f9">${escapeHtml(pedido.contacto_nome ?? '')}</strong>,</p>
        <div style="color:#e2e8f0;font-size:15px;line-height:1.6;white-space:pre-wrap">${escapeHtml(nota.texto || '')}</div>
        ${anexar ? `<p style="color:#94a3b8;font-size:13px;margin:20px 0 0">📎 ${anexos.length} anexo${anexos.length > 1 ? 's' : ''} neste email.</p>` : ''}
        ${links ? `<p style="color:#94a3b8;font-size:13px;margin:20px 0 6px">📎 Anexos (links válidos 30 dias):</p><ul style="margin:0;padding-left:18px">${links}</ul>` : ''}
        <p style="color:#64748b;font-size:13px;margin:28px 0 0">Para qualquer questão, basta responder a este email.<br>— ${pedido.tipo_pedido === 'reparacao' ? 'PPtronica · ' : ''}PP3D · pp3d.pt</p>
      </div>
    </div>`;

  try {
    const resend = new Resend(key);
    const { error } = await resend.emails.send({
      from,
      to: para,
      replyTo: dominioProprio ? responderA : pedido.contacto_email,
      subject: dominioProprio ? `PP3D — ${titulo}` : `[REENCAMINHAR a ${pedido.contacto_email}] PP3D — ${titulo}`,
      html,
      ...(attachments.length ? { attachments } : {}),
    });
    if (error) return { ok: false, error: error.message };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  await admin.from('prod_orcamento_notas').update({ enviado_em: new Date().toISOString(), enviado_para: para, visivel_cliente: true }).eq('id', nota.id);
  return { ok: true, para, aviso: dominioProprio ? undefined : `Foi para ${para} com aviso para reencaminhares ao cliente (domínio do email ainda não verificado).` };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await contexto();
  if ('erro' in ctx) return ctx.erro;
  const { data, error } = await ctx.admin.from('prod_orcamento_notas').select('*').eq('pedido_id', id).order('criado_em', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ notas: await comLinks(ctx.admin, data ?? []) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await contexto();
  if ('erro' in ctx) return ctx.erro;
  const { admin } = ctx;
  const b = await req.json().catch(() => ({}));

  const { data: pedido } = await admin.from('prod_pedidos_orcamento')
    .select('id, referencia, contacto_email, contacto_nome, design_nome, equipamento, tipo_pedido').eq('id', id).maybeSingle();
  if (!pedido) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });

  // 1) URL assinada para carregar um anexo diretamente para o Storage
  if (b.acao === 'preparar_anexo') {
    const nome = String(b.nome ?? 'ficheiro');
    if (Number(b.tamanho) > MAX_BYTES) return NextResponse.json({ error: `"${nome}" tem mais de 50 MB.` }, { status: 400 });
    const path = `${id}/${randomUUID()}-${nomeSeguro(nome)}`;
    const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) return NextResponse.json({ error: 'Não foi possível preparar o envio do anexo.' }, { status: 500 });
    return NextResponse.json({ bucket: BUCKET, path, token: data.token });
  }

  // 2) Criar nota (e, se pedido, enviar logo ao cliente)
  if (b.acao === 'criar') {
    const texto = String(b.texto ?? '').trim();
    const anexos: Anexo[] = (Array.isArray(b.anexos) ? b.anexos : [])
      .filter((a: any) => typeof a?.path === 'string' && a.path.startsWith(`${id}/`) && !a.path.includes('..'))
      .map((a: any) => ({ path: a.path, nome: String(a.nome ?? 'ficheiro').slice(0, 200), tipo: String(a.tipo ?? ''), tamanho: Number(a.tamanho) || 0 }));
    if (!texto && !anexos.length) return NextResponse.json({ error: 'Escreve uma nota ou junta um anexo.' }, { status: 400 });
    const criado_em = b.data ? new Date(`${b.data}T12:00:00`).toISOString() : undefined;
    const { data: nota, error } = await admin.from('prod_orcamento_notas')
      .insert({ pedido_id: id, texto, anexos, visivel_cliente: !!b.visivel_cliente, ...(criado_em ? { criado_em } : {}) }).select('*').single();
    if (error || !nota) return NextResponse.json({ error: error?.message ?? 'Erro ao guardar.' }, { status: 500 });
    if (!b.enviar) return NextResponse.json({ ok: true });
    const r = await enviarNota(admin, pedido, nota);
    return NextResponse.json(r.ok ? { ok: true, enviadoPara: r.para, aviso: r.aviso } : { ok: true, erroEnvio: r.error });
  }

  // 3) Enviar uma nota já guardada
  if (b.acao === 'enviar') {
    const { data: nota } = await admin.from('prod_orcamento_notas').select('*').eq('id', b.nota_id).eq('pedido_id', id).maybeSingle();
    if (!nota) return NextResponse.json({ error: 'Nota não encontrada.' }, { status: 404 });
    const r = await enviarNota(admin, pedido, nota);
    return r.ok ? NextResponse.json({ ok: true, enviadoPara: r.para, aviso: r.aviso }) : NextResponse.json({ error: r.error }, { status: 502 });
  }

  // 3b) Mostrar / ocultar a nota no dashboard do cliente
  if (b.acao === 'visibilidade') {
    const { error } = await admin.from('prod_orcamento_notas').update({ visivel_cliente: !!b.visivel }).eq('id', b.nota_id).eq('pedido_id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  // 4) Apagar nota (e os anexos no Storage)
  if (b.acao === 'apagar') {
    const { data: nota } = await admin.from('prod_orcamento_notas').select('id, anexos').eq('id', b.nota_id).eq('pedido_id', id).maybeSingle();
    if (!nota) return NextResponse.json({ error: 'Nota não encontrada.' }, { status: 404 });
    const paths = ((nota.anexos ?? []) as Anexo[]).map(a => a.path);
    if (paths.length) await admin.storage.from(BUCKET).remove(paths);
    await admin.from('prod_orcamento_notas').delete().eq('id', nota.id);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
}
