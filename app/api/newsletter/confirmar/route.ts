// Confirmação da subscrição (link do email de double opt-in).
// Na primeira confirmação cria o código único da oferta (1 mês de Plano Fundador Pro) e envia o email de boas-vindas.
import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { SITE, linkCancelar, OFERTA, codigoOferta } from '@/lib/newsletter';
import { remetente } from '@/lib/remetentes';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('t') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(token)) return NextResponse.redirect(`${SITE}/newsletter?erro=link`);
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: sub } = await admin.from('prod_newsletter_subscritores').select('id, email, nome, estado, oferta_codigo').eq('token', token).maybeSingle();
  if (!sub || sub.estado === 'cancelado') return NextResponse.redirect(`${SITE}/newsletter?erro=link`);

  const primeira = sub.estado === 'pendente';
  if (primeira) await admin.from('prod_newsletter_subscritores').update({ estado: 'ativo', confirmado_em: new Date().toISOString() }).eq('id', sub.id);
  const codigo = await codigoOferta(admin, sub);

  if (primeira && codigo && process.env.RESEND_API_KEY) {
    const { from, replyTo } = remetente('pp3d');
    const ola = sub.nome ? `Olá ${esc(String(sub.nome))},` : 'Olá,';
    const resgatar = `${SITE}/dashboard?codigo=${encodeURIComponent(codigo)}`;
    const validade = new Date(Date.now() + OFERTA.validadeDias * 86400000).toLocaleDateString('pt-PT');
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: from.replace(/^[^<]*</, 'PP3D Makers <'), to: sub.email, replyTo,
      subject: `🎁 O teu código: ${OFERTA.nome} grátis`,
      html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;background:#080c10;border-radius:14px;overflow:hidden;color:#cbd5e1">
        <img src="${SITE}${OFERTA.imagem}" alt="${OFERTA.nome}" width="560" style="display:block;width:100%;height:auto">
        <div style="padding:26px 28px">
          <h1 style="color:#f1f5f9;font-size:21px;margin:0 0 12px">Bem-vindo à newsletter PP3D Makers! 🎉</h1>
          <p style="font-size:15px;line-height:1.6">${ola} obrigado por subscreveres. Aqui está o teu presente: <strong style="color:#f1f5f9">${OFERTA.nome}</strong> (valor ${OFERTA.valor}).</p>
          <ul style="font-size:14px;line-height:1.8;padding-left:18px;margin:8px 0 18px">${OFERTA.vantagens.map(v => `<li>${v}</li>`).join('')}</ul>
          <div style="text-align:center;background:#0f172a;border:1px dashed #3b82f6;border-radius:12px;padding:16px;margin:0 0 18px">
            <div style="font-size:12px;color:#94a3b8;letter-spacing:.1em;text-transform:uppercase">O teu código</div>
            <div style="font-size:26px;font-weight:900;color:#f1f5f9;letter-spacing:.08em;margin-top:4px">${codigo}</div>
          </div>
          <p style="text-align:center;margin:0 0 20px"><a href="${resgatar}" style="background:#2563eb;color:#fff;padding:12px 26px;border-radius:10px;font-weight:700;text-decoration:none">Ativar o meu mês Pro</a></p>
          <p style="font-size:13px;line-height:1.6;color:#94a3b8"><strong style="color:#cbd5e1">Como ativar:</strong> cria a tua conta grátis em pp3d.pt (ou inicia sessão), abre o Dashboard e cola o código em “Tens um código?”. O código é só teu, serve uma vez e pode ser ativado até ${validade}. Os 30 dias contam a partir do momento em que o ativas.</p>
          <p style="font-size:14px;line-height:1.6">Todas as semanas vais receber modelos novos, notícias de impressão 3D e dicas de manutenção. Se tiveres dúvidas, responde a este email.</p>
          <p style="font-size:12px;color:#64748b;margin-top:22px">Oferta limitada a uma por pessoa e por conta. <a href="${linkCancelar(sub.email)}" style="color:#64748b">Cancelar subscrição</a>.</p>
        </div></div>`,
    }).catch(() => {});
  }
  return NextResponse.redirect(`${SITE}/newsletter?confirmado=1${codigo ? `&codigo=${encodeURIComponent(codigo)}` : ''}`);
}
