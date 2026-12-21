// Recolha + gravação das métricas de um post/anúncio no histórico permanente
// (prod_marketing_metricas / colunas de prod_marketing_ads). Partilhado pela rota
// estado-plataformas (botão Atualizar) e pelo cron diário sync-insights.
//
// Cada post pode ter saído em vários perfis de marca (PP3D, PPtronica…): os IDs da PP3D
// estão nas colunas meta_post_id/meta_post_id_ig/meta_container_ig e os dos outros em
// publicacoes_perfis. Grava-se uma linha por publicação + rede + perfil.
import type { SupabaseClient } from '@supabase/supabase-js';
import { estadoInstagram, estadoFacebook, estadoAnuncio, type EstadoPlataforma, type EstadoAnuncio } from '@/lib/meta';
import { ehPerfilMarca, PERFIL_PRINCIPAL, type PerfilMarca, type PublicacaoPerfil } from '@/lib/perfis-marca';

export const DIAS_JANELA = 30;
// O retrato final é tirado a partir deste dia, com folga para o cron falhar 1-2 dias.
export const DIAS_ARQUIVO = 28;

export interface PostParaMetricas {
  id: string;
  canal: string;
  video_url: string | null;
  publicado_em: string | null;
  meta_post_id: string | null;
  meta_post_id_ig: string | null;
  meta_container_ig: string | null;
  perfis?: string[] | null;
  publicacoes_perfis?: Record<string, PublicacaoPerfil> | null;
}

export interface EstadoPerfil {
  perfil: PerfilMarca;
  instagram: EstadoPlataforma | null;
  facebook: EstadoPlataforma | null;
}

/** Perfis onde o post saiu, cada um com os seus IDs da Meta. */
export function publicacoesDoPost(p: PostParaMetricas): { perfil: PerfilMarca; ids: PublicacaoPerfil }[] {
  const perfis: PerfilMarca[] = Array.isArray(p.perfis) && p.perfis.length
    ? p.perfis.filter(ehPerfilMarca)
    : [PERFIL_PRINCIPAL];
  return perfis.map(perfil => ({
    perfil,
    ids: perfil === PERFIL_PRINCIPAL
      ? { meta_post_id: p.meta_post_id, meta_post_id_ig: p.meta_post_id_ig, meta_container_ig: p.meta_container_ig }
      : { ...(p.publicacoes_perfis?.[perfil] ?? {}) },
  }));
}

function linha(postId: string, perfil: PerfilMarca, plataforma: 'instagram' | 'facebook', r: EstadoPlataforma, arquivar: boolean) {
  const m = r.metricas ?? {};
  return {
    post_id: postId,
    perfil,
    plataforma,
    estado: r.estado,
    link: r.link ?? null,
    visualizacoes: m.visualizacoes ?? 0,
    alcance: m.alcance ?? 0,
    gostos: m.gostos ?? 0,
    comentarios: m.comentarios ?? 0,
    guardados: m.guardados ?? 0,
    partilhas: m.partilhas ?? 0,
    metricas: m,
    atualizado_em: new Date().toISOString(),
    ...(arquivar ? { arquivado_em: new Date().toISOString() } : {}),
  };
}

/** Consulta a Meta para o post (em cada perfil onde saiu) e grava no histórico. */
export async function recolherMetricasPost(admin: SupabaseClient, p: PostParaMetricas) {
  const querIg = p.canal === 'instagram' || p.canal === 'ambos';
  const querFb = p.canal === 'facebook' || p.canal === 'ambos';
  const idadeDias = p.publicado_em ? (Date.now() - new Date(p.publicado_em).getTime()) / 86_400_000 : 0;
  const arquivar = idadeDias >= DIAS_ARQUIVO;

  const porPerfil: EstadoPerfil[] = await Promise.all(publicacoesDoPost(p).map(async ({ perfil, ids }) => {
    const [instagram, facebook] = await Promise.all([
      querIg ? estadoInstagram(ids.meta_post_id_ig ?? null, ids.meta_container_ig ?? null, perfil) : Promise.resolve(null),
      querFb ? estadoFacebook(ids.meta_post_id ?? null, !!p.video_url, perfil) : Promise.resolve(null),
    ]);
    return { perfil, instagram, facebook };
  }));

  const linhas = [];
  for (const { perfil, instagram, facebook } of porPerfil) {
    // Só gravamos quando a Meta deu números (publicado/a processar). Um erro
    // temporário não deve apagar o que já estava guardado.
    if (instagram && (instagram.estado === 'publicado' || instagram.estado === 'a_processar') && instagram.metricas) linhas.push(linha(p.id, perfil, 'instagram', instagram, arquivar));
    if (facebook && (facebook.estado === 'publicado' || facebook.estado === 'a_processar') && facebook.metricas) linhas.push(linha(p.id, perfil, 'facebook', facebook, arquivar));
  }
  if (linhas.length) {
    await admin.from('prod_marketing_metricas').upsert(linhas, { onConflict: 'post_id,plataforma,perfil' });
  }

  // Publicação apagada na rede (ou erro persistente muito depois da janela): marca o
  // estado mantendo os últimos números guardados e, se for altura, arquiva-a — senão
  // o cron voltaria a tentá-la todos os dias.
  for (const { perfil, instagram, facebook } of porPerfil) {
    for (const [plat, r] of [['instagram', instagram], ['facebook', facebook]] as const) {
      const desistir = r?.estado === 'removido' || (r?.estado === 'erro' && idadeDias >= DIAS_JANELA + 7);
      if (!r || !desistir) continue;
      const marca = { estado: r.estado, ...(arquivar ? { arquivado_em: new Date().toISOString() } : {}) };
      const { data: existe } = await admin.from('prod_marketing_metricas')
        .update(marca).eq('post_id', p.id).eq('plataforma', plat).eq('perfil', perfil).select('id');
      if (!existe?.length && arquivar) {
        await admin.from('prod_marketing_metricas').insert({ post_id: p.id, perfil, plataforma: plat, ...marca });
      }
    }
  }

  // Cache antigo (mantido por compatibilidade) — só do perfil principal.
  const principal = porPerfil.find(x => x.perfil === PERFIL_PRINCIPAL);
  const instagram = principal?.instagram ?? null;
  const facebook = principal?.facebook ?? null;
  const insights = { ...(instagram?.metricas ? { instagram: instagram.metricas } : {}), ...(facebook?.metricas ? { facebook: facebook.metricas } : {}) };
  if (Object.keys(insights).length) {
    await admin.from('prod_marketing_posts').update({ insights, updated_at: new Date().toISOString() }).eq('id', p.id);
  }

  return { instagram, facebook, porPerfil };
}

/** Consulta a Meta para o anúncio e grava gasto/impressões/alcance/cliques. */
export async function recolherMetricasAnuncio(admin: SupabaseClient, a: { id: string; meta_campaign_id: string | null; meta_ad_id: string | null }): Promise<EstadoAnuncio> {
  const meta = await estadoAnuncio(a.meta_campaign_id, a.meta_ad_id);
  if (!meta.erro && (meta.gastoCents > 0 || meta.impressoes > 0)) {
    await admin.from('prod_marketing_ads').update({
      gasto_real_cents: meta.gastoCents,
      impressoes: meta.impressoes,
      alcance: meta.alcance,
      cliques: meta.cliques,
      metricas_atualizadas_em: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', a.id);
  }
  return meta;
}
