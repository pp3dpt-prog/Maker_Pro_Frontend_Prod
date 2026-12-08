// Inquéritos de feedback para quem recusou um orçamento, não respondeu, ou fez perguntas e
// depois não disse mais nada. Um inquérito tem um token público (/inquerito/<token>), uma marca
// (PP3D ou PPtronica) e pode ser enviado por email (Resend) ou WhatsApp (link wa.me com a
// mensagem já escrita — o envio no WhatsApp é feito pelo admin, não há API).
import { Resend } from 'resend';
import type { SupabaseClient } from '@supabase/supabase-js';
import { remetente, type Marca } from '@/lib/remetentes';

import { MOTIVOS, NOME_MARCA, SITUACAO_LABEL, type Situacao } from '@/lib/inqueritos-config';
export { MOTIVOS, NOME_MARCA, SITUACAO_LABEL, type Situacao };
export type Canal = 'email' | 'whatsapp' | 'link';

export const SITE = () => process.env.NEXT_PUBLIC_SITE_URL || 'https://pp3d.pt';
export const linkInquerito = (token: string) => `${SITE()}/inquerito/${token}`;

/** Número português → formato internacional sem '+', para o wa.me. */
export function numeroWhatsApp(tel?: string | null): string | null {
  if (!tel) return null;
  let d = tel.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (/^9\d{8}$|^2\d{8}$/.test(d)) d = '351' + d;
  return /^\d{9,15}$/.test(d) ? d : null;
}

function primeiroNome(nome?: string | null) {
  return (nome ?? '').trim().split(/\s+/)[0] || '';
}

export function mensagemWhatsApp(i: { marca: Marca; nome?: string | null; token: string }): string {
  const ola = primeiroNome(i.nome) ? `Olá ${primeiroNome(i.nome)}!` : 'Olá!';
  return `${ola} Aqui é o Pedro, da ${NOME_MARCA[i.marca]}. 🙂\n\n` +
    `Estamos sempre a tentar melhorar e a sua opinião ajudava-nos muito. ` +
    `Tem 1 minuto para responder a umas perguntas rápidas?\n\n${linkInquerito(i.token)}\n\nObrigado!`;
}

export function linkWhatsApp(i: { marca: Marca; nome?: string | null; telefone?: string | null; token: string }): string {
  const num = numeroWhatsApp(i.telefone);
  const texto = encodeURIComponent(mensagemWhatsApp(i));
  return num ? `https://wa.me/${num}?text=${texto}` : `https://wa.me/?text=${texto}`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Envia o inquérito por email. Devolve null se correu bem, ou a mensagem de erro. */
export async function enviarEmailInquerito(i: {
  marca: Marca; nome?: string | null; email: string; token: string; assunto?: string | null; situacao: Situacao;
}): Promise<string | null> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return 'RESEND_API_KEY não configurada.';
  const marca = NOME_MARCA[i.marca];
  const cor = i.marca === 'pptronica' ? '#0891b2' : '#2563eb';
  const ola = primeiroNome(i.nome) ? `Olá ${esc(primeiroNome(i.nome))},` : 'Olá,';
  const sobre = i.assunto ? ` sobre <strong>${esc(i.assunto)}</strong>` : '';
  const intro = i.situacao === 'recusou'
    ? `Vimos que decidiu não avançar com o nosso orçamento${sobre}. Não faz mal nenhum — mas gostávamos muito de perceber porquê.`
    : i.situacao === 'sem_resposta'
      ? `Há uns dias enviámos-lhe um orçamento${sobre} e não voltámos a ter notícias suas. Sem pressão nenhuma — só gostávamos de perceber o que podíamos ter feito melhor.`
      : `Há pouco tempo falou connosco${sobre}. Gostávamos de saber como correu e o que podíamos ter feito melhor.`;
  const url = linkInquerito(i.token);
  const { from, replyTo } = remetente(i.marca);
  try {
    const resend = new Resend(key);
    const r = await resend.emails.send({
      from, replyTo, to: i.email,
      subject: `${marca} — 1 minuto para nos ajudar a melhorar?`,
      html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;line-height:1.6">
        <p style="margin:0 0 12px">${ola}</p>
        <p style="margin:0 0 12px">${intro}</p>
        <p style="margin:0 0 20px">São só umas perguntas rápidas (cerca de 1 minuto) e cada resposta é lida por nós.</p>
        <p style="margin:0 0 24px"><a href="${url}" style="display:inline-block;background:${cor};color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">Responder ao inquérito</a></p>
        <p style="margin:0 0 4px">Obrigado,<br>Pedro — ${marca}</p>
        <p style="margin:24px 0 0;font-size:12px;color:#94a3b8">Se preferir, pode simplesmente responder a este email.</p>
      </div>`,
    });
    if ((r as { error?: { message?: string } }).error) return (r as { error: { message?: string } }).error.message ?? 'Erro no envio.';
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Cria um inquérito (e envia por email se canal='email'). Devolve o registo, o link e o link de WhatsApp. */
export async function criarInquerito(admin: SupabaseClient, o: {
  marca: Marca; situacao: Situacao; canal: Canal;
  pedido_id?: string | null; nome?: string | null; email?: string | null; telefone?: string | null; assunto?: string | null;
}) {
  const { data, error } = await admin.from('prod_inqueritos').insert({
    marca: o.marca, situacao: o.situacao, pedido_id: o.pedido_id ?? null,
    nome: o.nome?.trim() || null, email: o.email?.trim() || null, telefone: o.telefone?.trim() || null,
    assunto: o.assunto?.trim() || null,
  }).select('id, token, marca, nome, email, telefone, assunto, situacao').single();
  if (error || !data) return { error: error?.message ?? 'Erro ao criar o inquérito.' } as const;

  let erroEnvio: string | null = null;
  if (o.canal === 'email') {
    if (!data.email) erroEnvio = 'Sem email do cliente.';
    else erroEnvio = await enviarEmailInquerito({ ...data, email: data.email });
  }
  if (!erroEnvio) {
    await admin.from('prod_inqueritos').update({ canal_envio: o.canal, enviado_em: o.canal === 'link' ? null : new Date().toISOString() }).eq('id', data.id);
  }
  return {
    inquerito: data,
    link: linkInquerito(data.token),
    whatsapp: linkWhatsApp(data),
    erroEnvio,
  } as const;
}
