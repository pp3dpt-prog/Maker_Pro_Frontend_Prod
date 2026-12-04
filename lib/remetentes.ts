// Remetentes de email (Resend). Com o domínio pp3d.pt verificado no Resend, qualquer endereço
// @pp3d.pt pode enviar. Os endereços @pp3d.pt não são caixas de correio: as respostas dos clientes
// vão sempre para um Gmail (reply-to) — PP3D → pp3d.pt@gmail.com, PPtronica → pptronica@gmail.com.

export type Marca = 'pp3d' | 'pptronica';

export const REMETENTE_GERAL = () => process.env.RESEND_FROM_EMAIL || 'PP3D <onboarding@resend.dev>';

/** Domínio próprio verificado? (sem ele, o Resend só entrega ao email da própria conta) */
export const temDominioProprio = (from: string) => !/resend\.dev/i.test(from);

/** Reparações (PPtronica): RESEND_FROM_PPTRONICA, ou pptronica@<domínio do remetente geral>. */
export function remetenteReparacoes(): string {
  if (process.env.RESEND_FROM_PPTRONICA) return process.env.RESEND_FROM_PPTRONICA;
  const geral = REMETENTE_GERAL();
  const dominio = geral.match(/@([^>\s]+)/)?.[1];
  if (!dominio || !temDominioProprio(geral)) return geral;
  return `PPtronica · PP3D <pptronica@${dominio}>`;
}

/** Email do admin: recebe os avisos internos (encomendas, pedidos, testes). */
export const emailAdmin = () => process.env.PEDIDOS_ADMIN_EMAIL || 'pp3d.pt@gmail.com';

/** Para onde vão as respostas dos clientes, por marca. */
export function responderPara(marca: Marca): string {
  if (marca === 'pptronica') return process.env.PPTRONICA_REPLY_EMAIL || 'pptronica@gmail.com';
  return process.env.PP3D_REPLY_EMAIL || emailAdmin();
}

/** Remetente + reply-to de um email para clientes, conforme a marca. */
export function remetente(marca: Marca): { from: string; replyTo: string } {
  return { from: marca === 'pptronica' ? remetenteReparacoes() : REMETENTE_GERAL(), replyTo: responderPara(marca) };
}

/** Marca de um pedido de orçamento: reparações são PPtronica. */
export const marcaDoPedido = (p: { tipo_pedido?: string | null }): Marca => (p.tipo_pedido === 'reparacao' ? 'pptronica' : 'pp3d');
