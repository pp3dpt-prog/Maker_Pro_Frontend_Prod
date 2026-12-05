// Confirmação da subscrição (link do email de double opt-in).
// Na primeira confirmação envia o email de boas-vindas com a oferta: STL gratuito dos clips de bobine.
import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { SITE, linkCancelar, OFERTA } from '@/lib/newsletter';
import { remetente } from '@/lib/remetentes';

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('t') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(token)) return NextResponse.redirect(`${SITE}/newsletter?erro=link`);
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: sub } = await admin.from('prod_newsletter_subscritores').select('id, email, nome, estado').eq('token', token).maybeSingle();
  if (!sub || sub.estado === 'cancelado') return NextResponse.redirect(`${SITE}/newsletter?erro=link`);

  if (sub.estado === 'pendente') {
    await admin.from('prod_newsletter_subscritores').update({ estado: 'ativo', confirmado_em: new Date().toISOString() }).eq('id', sub.id);
    if (process.env.RESEND_API_KEY) {
      const { from, replyTo } = remetente('pp3d');
      const ola = sub.nome ? `Olá ${String(sub.nome).replace(/</g, '&lt;')},` : 'Olá,';
      await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: from.replace(/^[^<]*</, 'PP3D Makers <'), to: sub.email, replyTo,
        subject: '🎁 O teu STL grátis: clips de bobine PP3D',
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;background:#080c10;border-radius:14px;overflow:hidden;color:#cbd5e1">
          <img src="${SITE}${OFERTA.imagem}" alt="Clips de bobine PP3D" width="560" style="display:block;width:100%;height:auto">
          <div style="padding:26px 28px">
            <h1 style="color:#f1f5f9;font-size:21px;margin:0 0 12px">Bem-vindo à newsletter PP3D Makers! 🎉</h1>
            <p style="font-size:15px;line-height:1.6">${ola} obrigado por subscreveres. Como prometido, aqui está o teu presente: <strong style="color:#f1f5f9">4 clips de bobine</strong> para segurar a ponta do filamento de 1,75 mm, para abas de 3, 4, 5 e 6 mm.</p>
            <p style="text-align:center;margin:22px 0"><a href="${SITE}${OFERTA.stl}" style="background:#2563eb;color:#fff;padding:12px 26px;border-radius:10px;font-weight:700;text-decoration:none">⬇️ Descarregar STL</a></p>
            <p style="font-size:13px;line-height:1.6;color:#94a3b8"><strong style="color:#cbd5e1">Como imprimir:</strong> deitado, sem suportes, PLA ou PETG, 0,2 mm, 3 perímetros. Experimenta primeiro o clip com o número da espessura da aba da tua bobine. O ficheiro <a href="${SITE}${OFERTA.scad}" style="color:#60a5fa">OpenSCAD</a> também está disponível, se quiseres ajustar as medidas.</p>
            <p style="font-size:14px;line-height:1.6">Todas as semanas vais receber modelos novos, notícias de impressão 3D e dicas de manutenção. Se tiveres dúvidas ou sugestões, responde a este email.</p>
            <p style="font-size:12px;color:#64748b;margin-top:22px">Design original PP3D.pt — uso pessoal livre. <a href="${linkCancelar(sub.email)}" style="color:#64748b">Cancelar subscrição</a>.</p>
          </div></div>`,
      }).catch(() => {});
    }
  }
  return NextResponse.redirect(`${SITE}/newsletter?confirmado=1`);
}
