// Remetentes de email (Resend). Com o domínio pp3d.pt verificado no Resend, qualquer endereço
// @pp3d.pt pode enviar; as respostas vão para o email do admin (reply-to), que tem caixa de correio.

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

export const emailAdmin = () => process.env.PEDIDOS_ADMIN_EMAIL || 'pp3d.pt@gmail.com';
