// Newsletter de makers: geração automática do rascunho semanal (Gemini + dados da loja),
// HTML do email, destinatários e links de cancelamento.
import { createHmac } from 'crypto';
import { GoogleGenAI } from '@google/genai';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

export const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://pp3d.pt';
export const LISTAS = { contas: 'Makers com conta', subscritores: 'Subscritores do formulário' } as const;
export type Destino = keyof typeof LISTAS;

// Oferta para quem subscreve: 1 mês de Plano Fundador Pro, com um código único por subscritor
// (enviado no email de boas-vindas; resgata-se no dashboard; no máximo um por conta).
export const OFERTA = {
  nome: '1 mês de Plano Fundador Pro',
  planoId: process.env.NEWSLETTER_OFERTA_PLANO_ID || '484320c3-89df-4640-aef2-efdffd1562b0',
  dias: 30,
  validadeDias: 60,      // prazo para resgatar o código
  valor: '14,90 €',
  vantagens: ['50 downloads de modelos paramétricos', 'Licença comercial (podes vender as peças)', 'Acesso a modelos exclusivos'],
  imagem: '/newsletter/oferta-pro.png',
};

/** Código único da oferta para este subscritor (reutiliza o que já tiver). */
export async function codigoOferta(admin: Admin, sub: { id: string; email: string; oferta_codigo?: string | null }): Promise<string | null> {
  if (sub.oferta_codigo) return sub.oferta_codigo;
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const bytes = (await import('crypto')).randomBytes(8);
    const codigo = 'PRO-' + Array.from(bytes, b => alfabeto[b % alfabeto.length]).join('');
    const { error } = await admin.from('prod_cupons').insert({
      codigo, tipo: 'plano', plano_id: OFERTA.planoId, plano_dias: OFERTA.dias, max_usos: 1, um_por_utilizador: true, ativo: true,
      validade: new Date(Date.now() + OFERTA.validadeDias * 86400000).toISOString(), notas: `newsletter: ${sub.email}`,
    });
    if (!error) {
      await admin.from('prod_newsletter_subscritores').update({ oferta_codigo: codigo }).eq('id', sub.id);
      return codigo;
    }
  }
  return null;
}


export type Item = { nome: string; texto: string; url: string; imagem?: string | null };
export type Secao =
  | { tipo: 'intro'; texto: string }
  | { tipo: 'produtos'; titulo: string; texto?: string; itens: Item[] }
  | { tipo: 'artigo'; titulo: string; texto: string; fontes?: { titulo: string; url: string }[] }
  | { tipo: 'dica'; titulo: string; texto: string }
  | { tipo: 'fecho'; texto: string };

export type Edicao = { id?: string; assunto: string; preheader?: string | null; secoes: Secao[] };

// ── Semana ISO (ex.: 2026-W49): uma edição automática por semana ──
export function semanaISO(d = new Date()): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dia = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dia);
  const ano = t.getUTCFullYear();
  const semana = Math.ceil(((t.getTime() - Date.UTC(ano, 0, 1)) / 86400000 + 1) / 7);
  return `${ano}-W${String(semana).padStart(2, '0')}`;
}

// ── Cancelamento: link assinado por email (serve para subscritores e para quem tem conta) ──
const segredo = () => process.env.NEWSLETTER_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'pp3d';
export const assinatura = (email: string) => createHmac('sha256', segredo()).update(email.trim().toLowerCase()).digest('hex').slice(0, 32);
export const linkCancelar = (email: string) => `${SITE}/newsletter/cancelar?e=${encodeURIComponent(email)}&t=${assinatura(email)}`;

// ── Destinatários (sem repetidos e sem quem cancelou) ──
export async function destinatarios(admin: Admin, destinos: Destino[]): Promise<string[]> {
  const emails = new Set<string>();
  if (destinos.includes('contas')) {
    const { data } = await admin.from('prod_perfis').select('email').in('tipo_utilizador', ['maker', 'ambos']).not('email', 'is', null);
    for (const p of data ?? []) emails.add(String(p.email).trim().toLowerCase());
  }
  if (destinos.includes('subscritores')) {
    const { data } = await admin.from('prod_newsletter_subscritores').select('email').eq('lista', 'makers').eq('estado', 'ativo');
    for (const s of data ?? []) emails.add(String(s.email).trim().toLowerCase());
  }
  const { data: cancelados } = await admin.from('prod_newsletter_subscritores').select('email').eq('lista', 'makers').eq('estado', 'cancelado');
  for (const c of cancelados ?? []) emails.delete(String(c.email).trim().toLowerCase());
  return [...emails].filter(e => /\S+@\S+\.\S+/.test(e));
}

// ── HTML do email ──
const esc = (s: string) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const paragrafos = (t: string) => esc(t).split(/\n{2,}/).map(p => `<p style="margin:0 0 12px;color:#cbd5e1;font-size:15px;line-height:1.65">${p.replace(/\n/g, '<br>')}</p>`).join('');
const titulo = (t: string, emoji = '') => `<h2 style="margin:28px 0 12px;color:#f1f5f9;font-size:19px;font-weight:800">${emoji ? emoji + ' ' : ''}${esc(t)}</h2>`;

export function renderHtml(e: Edicao, emailDestino?: string): string {
  const corpo = e.secoes.map(s => {
    switch (s.tipo) {
      case 'intro': return paragrafos(s.texto);
      case 'fecho': return `<div style="margin-top:28px">${paragrafos(s.texto)}</div>`;
      case 'dica': return titulo(s.titulo, '🔧') + `<div style="background:#0f172a;border-left:3px solid #3b82f6;border-radius:8px;padding:14px 16px">${paragrafos(s.texto)}</div>`;
      case 'artigo': return titulo(s.titulo, '📰') + paragrafos(s.texto) + (s.fontes?.length
        ? `<p style="margin:0 0 8px;color:#64748b;font-size:12px">Fontes: ${s.fontes.map(f => `<a href="${esc(f.url)}" style="color:#60a5fa">${esc(f.titulo || f.url)}</a>`).join(' · ')}</p>` : '');
      case 'produtos': return titulo(s.titulo, '✨') + (s.texto ? paragrafos(s.texto) : '') + s.itens.map(i => `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px;background:#0f172a;border:1px solid #1e293b;border-radius:12px">
          <tr>
            ${i.imagem ? `<td width="104" style="padding:12px 0 12px 12px;vertical-align:top"><a href="${esc(i.url)}"><img src="${esc(i.imagem)}" width="92" height="92" alt="" style="display:block;width:92px;height:92px;object-fit:cover;border-radius:8px"></a></td>` : ''}
            <td style="padding:12px 14px;vertical-align:top">
              <a href="${esc(i.url)}" style="color:#f1f5f9;font-weight:700;font-size:15px;text-decoration:none">${esc(i.nome)}</a>
              <p style="margin:6px 0 8px;color:#94a3b8;font-size:14px;line-height:1.55">${esc(i.texto)}</p>
              <a href="${esc(i.url)}" style="color:#60a5fa;font-size:13px;font-weight:700;text-decoration:none">Ver →</a>
            </td>
          </tr>
        </table>`).join('');
    }
  }).join('');

  const rodape = emailDestino
    ? `Recebeste este email porque és maker no pp3d.pt ou subscreveste a newsletter. <a href="${linkCancelar(emailDestino)}" style="color:#64748b">Cancelar subscrição</a>.`
    : 'Pré-visualização — no envio, cada email leva o link de cancelar subscrição.';

  return `<!DOCTYPE html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(e.assunto)}</title></head>
<body style="margin:0;padding:0;background:#05080c">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(e.preheader ?? '')}</span>
  <div style="max-width:600px;margin:0 auto;padding:24px 12px;font-family:Inter,Arial,sans-serif">
    <div style="background:#080c10;border:1px solid #1e293b;border-radius:16px;overflow:hidden">
      <div style="background:linear-gradient(135deg,#1d4ed8,#7c3aed);padding:26px 28px">
        <div style="color:#dbeafe;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase">Newsletter Makers</div>
        <div style="color:#fff;font-size:22px;font-weight:900;margin-top:4px">PP3D<span style="color:#93c5fd">.pt</span></div>
      </div>
      <div style="padding:24px 28px 28px">${corpo}
        <div style="text-align:center;margin-top:26px">
          <a href="${SITE}/makers" style="display:inline-block;background:#2563eb;color:#fff;padding:12px 26px;border-radius:10px;font-weight:700;font-size:14px;text-decoration:none">Ir para a área de makers</a>
        </div>
      </div>
    </div>
    <p style="color:#475569;font-size:12px;line-height:1.6;text-align:center;margin:16px 8px 0">${rodape}<br>PP3D.pt · Carnaxide, Lisboa</p>
  </div>
</body></html>`;
}

// ── Geração automática do rascunho ──
const DIAS = 14;

export async function gerarEdicao(admin: Admin, opts: { forcar?: boolean } = {}): Promise<{ ok: true; id: string; existente?: boolean } | { ok: false; error: string }> {
  const semana = semanaISO();
  if (!opts.forcar) {
    const { data: ja } = await admin.from('prod_newsletter_edicoes').select('id').eq('lista', 'makers').eq('semana', semana).maybeSingle();
    if (ja) return { ok: true, id: ja.id, existente: true };
  }
  if (!process.env.GEMINI_API_KEY) return { ok: false, error: 'GEMINI_API_KEY não configurada.' };

  const desde = new Date(Date.now() - DIAS * 86400000).toISOString();

  // Produtos novos (peças) e filamentos ativos; se não houver novidades, alguns destaques
  const sel = 'id, slug, nome, descricao, tipo, created_at, prod_loja_imagens(url, ordem)';
  const { data: novos } = await admin.from('prod_loja_produtos').select(sel).eq('estado', 'ativo').eq('tipo', 'peca').gte('created_at', desde).order('created_at', { ascending: false }).limit(4);
  let produtos = novos ?? [];
  let produtosSaoNovos = produtos.length > 0;
  if (!produtosSaoNovos) {
    const { data } = await admin.from('prod_loja_produtos').select(sel).eq('estado', 'ativo').eq('tipo', 'peca').order('updated_at', { ascending: false }).limit(20);
    produtos = (data ?? []).sort(() => Math.random() - 0.5).slice(0, 3);
    produtosSaoNovos = false;
  }
  const { data: filamentos } = await admin.from('prod_loja_produtos').select(sel).eq('estado', 'ativo').eq('tipo', 'filamento').order('created_at', { ascending: false }).limit(3);
  const { data: modelos } = await admin.from('prod_designs').select('id, nome, descricao, thumbnail_url, image_url, familia, criado_em')
    .eq('estado', 'ativo').not('acesso_maker', 'is', null).gte('criado_em', desde).order('criado_em', { ascending: false }).limit(4);

  // Temas já usados (para não repetir dicas e artigos)
  const { data: anteriores } = await admin.from('prod_newsletter_edicoes').select('secoes').eq('lista', 'makers').order('created_at', { ascending: false }).limit(10);
  const usados = (anteriores ?? []).flatMap((e: any) => (e.secoes ?? []).filter((s: any) => s.tipo === 'dica' || s.tipo === 'artigo').map((s: any) => s.titulo)).filter(Boolean);

  const img = (p: any) => [...(p.prod_loja_imagens ?? [])].sort((a: any, b: any) => (a.ordem ?? 0) - (b.ordem ?? 0))[0]?.url ?? null;
  const resumo = (t?: string | null) => (t ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300);
  const catalogo = {
    produtos: produtos.map((p: any) => ({ id: p.id, nome: p.nome, descricao: resumo(p.descricao) })),
    filamentos: (filamentos ?? []).map((p: any) => ({ id: p.id, nome: p.nome, descricao: resumo(p.descricao) })),
    modelos: (modelos ?? []).map((d: any) => ({ id: d.id, nome: d.nome, descricao: resumo(d.descricao) })),
  };

  const hoje = new Date().toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' });
  const prompt = `Escreve a newsletter semanal da PP3D.pt para MAKERS (pessoas com impressoras 3D FDM), em português de Portugal.
Data de hoje: ${hoje}. Tom próximo, técnico mas acessível, sem exageros. Nunca inventes preços, prazos, descontos ou características dos produtos que não estejam na descrição.

Dados da PP3D (usa só estes para produtos e modelos):
${JSON.stringify(catalogo)}
${produtosSaoNovos ? 'Os "produtos" são novidades das últimas duas semanas.' : 'Não houve peças novas: os "produtos" são destaques da loja (não digas que são novos).'}
Os "modelos" são modelos paramétricos novos na área de makers (geram STL personalizados).
${catalogo.filamentos.length ? 'Os "filamentos" estão à venda na PP3D (só para makers).' : 'Ainda não há filamentos à venda: na secção de filamentos escreve um pequeno guia sobre um tipo de filamento (características, temperaturas típicas, para que serve), sem referir produtos.'}

Pesquisa na web UMA notícia ou novidade relevante e real de impressão 3D dos últimos 30 dias (nova impressora, material, técnica, software/firmware, curiosidade) e resume-a com as fontes.
Escreve também UMA dica prática de manutenção de impressoras 3D FDM (passo a passo curto).
Não repitas estes temas já usados: ${JSON.stringify(usados)}.

Responde APENAS com JSON válido (sem markdown) com esta forma:
{"assunto": "assunto do email, máx. 60 caracteres, apelativo",
 "preheader": "frase curta que aparece na pré-visualização, máx. 90 caracteres",
 "intro": "2-3 frases de abertura",
 "produtos": [{"id": "...", "texto": "1-2 frases sobre o produto para makers"}],
 "modelos": [{"id": "...", "texto": "1-2 frases"}],
 "filamentos_titulo": "título da secção de filamentos",
 "filamentos_texto": "texto da secção (guia, se não houver filamentos; senão 1 frase de introdução)",
 "filamentos": [{"id": "...", "texto": "1-2 frases"}],
 "artigo": {"titulo": "...", "texto": "2-3 parágrafos separados por linha em branco", "fontes": [{"titulo": "...", "url": "https://..."}]},
 "dica": {"titulo": "...", "texto": "passos curtos, um por linha"},
 "fecho": "1-2 frases de despedida, convidando a responder ao email com dúvidas ou sugestões"}`;

  let dados: any;
  let fontesGrounding: { titulo: string; url: string }[] = [];
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    let r: any;
    try {
      // Com pesquisa Google, para a notícia da semana ser real e com fontes
      r = await ai.models.generateContent({
        model: 'gemini-3.6-flash',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { tools: [{ googleSearch: {} }] },
      });
    } catch {
      // Sem pesquisa (ex.: não disponível no plano): em vez de notícia, um assunto intemporal, sem fontes inventadas
      r = await ai.models.generateContent({
        model: 'gemini-3.6-flash',
        contents: [{ role: 'user', parts: [{ text: prompt.replace(/Pesquisa na web UMA notícia[^\n]*\n/, 'Em vez de notícia, escreve sobre UM assunto interessante e intemporal de impressão 3D (técnica, material ou curiosidade), com "fontes": [].\n') }] }],
        config: { responseMimeType: 'application/json' },
      });
    }
    const bruto = String(r.text ?? '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    const ini = bruto.indexOf('{'), fim = bruto.lastIndexOf('}');
    dados = JSON.parse(bruto.slice(ini, fim + 1));
    fontesGrounding = (r.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [])
      .map((c: any) => ({ titulo: c.web?.title ?? '', url: c.web?.uri ?? '' })).filter((f: any) => f.url).slice(0, 3);
  } catch (e) {
    return { ok: false, error: `Erro ao gerar o texto: ${e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200)}` };
  }

  const textoDe = (lista: any[], id: string) => String(lista?.find?.((x: any) => x.id === id)?.texto ?? '');
  const secoes: Secao[] = [{ tipo: 'intro', texto: String(dados.intro ?? '') }];

  const itensModelos: Item[] = (modelos ?? []).map((d: any) => ({
    nome: d.nome, texto: textoDe(dados.modelos, d.id) || resumo(d.descricao).slice(0, 160),
    url: `${SITE}/customizador?id=${d.id}`, imagem: d.thumbnail_url || d.image_url || null,
  }));
  if (itensModelos.length) secoes.push({ tipo: 'produtos', titulo: 'Modelos novos na área de makers', itens: itensModelos });

  const itensProdutos: Item[] = produtos.map((p: any) => ({
    nome: p.nome, texto: textoDe(dados.produtos, p.id) || resumo(p.descricao).slice(0, 160), url: `${SITE}/produto/${p.slug}`, imagem: img(p),
  }));
  if (itensProdutos.length) secoes.push({ tipo: 'produtos', titulo: produtosSaoNovos ? 'Novidades na loja' : 'Destaques da loja', itens: itensProdutos });

  const itensFil: Item[] = (filamentos ?? []).map((p: any) => ({
    nome: p.nome, texto: textoDe(dados.filamentos, p.id) || resumo(p.descricao).slice(0, 160), url: `${SITE}/produto/${p.slug}`, imagem: img(p),
  }));
  secoes.push({ tipo: 'produtos', titulo: String(dados.filamentos_titulo || 'Filamentos'), texto: String(dados.filamentos_texto ?? ''), itens: itensFil });

  if (dados.artigo?.titulo) {
    const fontes = (Array.isArray(dados.artigo.fontes) ? dados.artigo.fontes : []).filter((f: any) => /^https?:\/\//.test(f?.url ?? '')).slice(0, 3);
    secoes.push({ tipo: 'artigo', titulo: String(dados.artigo.titulo), texto: String(dados.artigo.texto ?? ''), fontes: fontes.length ? fontes : fontesGrounding });
  }
  if (dados.dica?.titulo) secoes.push({ tipo: 'dica', titulo: String(dados.dica.titulo), texto: String(dados.dica.texto ?? '') });
  if (dados.fecho) secoes.push({ tipo: 'fecho', texto: String(dados.fecho) });

  const { data: nova, error } = await admin.from('prod_newsletter_edicoes').insert({
    lista: 'makers', semana: opts.forcar ? null : semana,
    assunto: String(dados.assunto || 'Novidades PP3D para makers').slice(0, 120),
    preheader: String(dados.preheader ?? '').slice(0, 200), secoes, estado: 'rascunho',
  }).select('id').single();
  if (error || !nova) return { ok: false, error: error?.message ?? 'Erro ao guardar o rascunho.' };
  return { ok: true, id: nova.id };
}

// ── Fila de envio: no máximo LIMITE_DIARIO emails de newsletter por dia (hora de Lisboa); o resto
//    fica pendente e segue nos dias seguintes (cron diário /api/cron/newsletter-fila). ──
export const LIMITE_DIARIO = Math.max(1, Number(process.env.NEWSLETTER_LIMITE_DIARIO) || 50);

/** Início do dia de hoje em Lisboa, em ISO (UTC). */
function inicioDiaLisboa(): string {
  const agora = new Date();
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(agora);
  const v = (t: string) => Number(partes.find(p => p.type === t)?.value);
  // Diferença entre a hora de Lisboa e UTC (0 ou 1 h)
  const offsetH = ((v('hour') % 24) - agora.getUTCHours() + 24) % 24;
  return new Date(Date.UTC(v('year'), v('month') - 1, v('day')) - offsetH * 3600000).toISOString();
}

export async function enviadosHoje(admin: Admin): Promise<number> {
  const { count } = await admin.from('prod_newsletter_envios').select('id', { count: 'exact', head: true })
    .eq('estado', 'enviado').gte('enviado_em', inicioDiaLisboa());
  return count ?? 0;
}

/** Envia os pendentes da fila até ao limite de hoje. Devolve quantos enviou e quantos ficam para depois. */
export async function processarFila(admin: Admin): Promise<{ enviados: number; pendentes: number; erros: string[] }> {
  const { Resend } = await import('resend');
  const { remetente } = await import('@/lib/remetentes');
  const erros: string[] = [];
  let enviados = 0;
  const key = process.env.RESEND_API_KEY;
  const restante = LIMITE_DIARIO - await enviadosHoje(admin);

  if (key && restante > 0) {
    const { data: fila } = await admin.from('prod_newsletter_envios').select('id, edicao_id, email')
      .eq('estado', 'pendente').order('created_at').limit(restante);
    const ids = [...new Set((fila ?? []).map((f: any) => f.edicao_id))];
    const { data: eds } = ids.length ? await admin.from('prod_newsletter_edicoes').select('id, assunto, preheader, secoes').in('id', ids) : { data: [] };
    const porId = Object.fromEntries((eds ?? []).map((e: any) => [e.id, e]));
    const { from: geral, replyTo } = remetente('pp3d');
    const from = geral.replace(/^[^<]*</, 'PP3D Makers <');
    const resend = new Resend(key);

    for (let i = 0; i < (fila ?? []).length; i += 100) {
      const lote = (fila ?? []).slice(i, i + 100).filter((f: any) => porId[f.edicao_id]);
      if (!lote.length) continue;
      const { error } = await resend.batch.send(lote.map((f: any) => {
        const ed = porId[f.edicao_id];
        const unsub = `${SITE}/api/newsletter/cancelar?e=${encodeURIComponent(f.email)}&t=${assinatura(f.email)}`;
        return {
          from, to: f.email, replyTo, subject: ed.assunto,
          html: renderHtml({ assunto: ed.assunto, preheader: ed.preheader, secoes: ed.secoes }, f.email),
          headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        };
      }));
      const loteIds = lote.map((f: any) => f.id);
      if (error) {
        erros.push(error.message);
        // Erros de limite/temporários ficam pendentes para a próxima vez; os outros ficam marcados
        if (!/rate|limit|quota|429/i.test(error.message)) await admin.from('prod_newsletter_envios').update({ estado: 'erro', erro: error.message.slice(0, 300) }).in('id', loteIds);
        break;
      }
      await admin.from('prod_newsletter_envios').update({ estado: 'enviado', enviado_em: new Date().toISOString() }).in('id', loteIds);
      enviados += lote.length;
    }
  }

  // Atualiza as edições em envio: contagem e, quando a fila acaba, passa a "enviada"
  const { data: emEnvio } = await admin.from('prod_newsletter_edicoes').select('id').eq('estado', 'a_enviar');
  for (const e of emEnvio ?? []) {
    const conta = async (estado: string) => (await admin.from('prod_newsletter_envios').select('id', { count: 'exact', head: true }).eq('edicao_id', e.id).eq('estado', estado)).count ?? 0;
    const [feitos, falta] = await Promise.all([conta('enviado'), conta('pendente')]);
    await admin.from('prod_newsletter_edicoes').update({
      enviados: feitos, ...(falta === 0 ? { estado: 'enviada', enviada_em: new Date().toISOString() } : {}),
    }).eq('id', e.id);
  }
  const { count: pendentes } = await admin.from('prod_newsletter_envios').select('id', { count: 'exact', head: true }).eq('estado', 'pendente');
  return { enviados, pendentes: pendentes ?? 0, erros };
}
