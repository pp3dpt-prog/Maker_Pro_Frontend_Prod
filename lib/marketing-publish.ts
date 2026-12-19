// Lógica partilhada de publicação de um post (usada pela rota publicar-agora
// e pelo cron de agendados) — para não duplicar o fluxo em dois sítios.
// Posts com video_url são Reels; os outros são publicações de imagem.
//
// Cada post pode sair em vários perfis de marca (coluna `perfis`, ex.: ['pp3d','pptronica']).
// Os IDs da Meta do perfil principal (PP3D) ficam nas colunas de sempre (meta_post_id,
// meta_post_id_ig, meta_container_ig) — Analytics e anúncios pagos continuam a usá-las.
// Os dos outros perfis ficam em `publicacoes_perfis` ({ pptronica: { meta_post_id, … } }).
// `legendas_perfis` permite um texto diferente por perfil; sem ele usa-se `legenda`.
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  publicarFacebook, publicarInstagram, MetaApiError,
  publicarFacebookCarrossel, publicarInstagramCarrossel,
  publicarReelFacebook, criarContainerReelInstagram, estadoContainerInstagram, publicarContainerInstagram,
} from '@/lib/meta';
import { ehPerfilMarca, nomePerfil, PERFIL_PRINCIPAL, type PerfilMarca, type PublicacaoPerfil } from '@/lib/perfis-marca';

export type ResultadoPublicacao =
  | { ok: true; post: unknown }
  | { ok: false; pendente?: false; error: string }
  // Reel do Instagram ainda em processamento na Meta: fica 'agendado' e o cron conclui.
  | { ok: false; pendente: true; error: string };

export async function publicarPostMarketing(admin: SupabaseClient, postId: string): Promise<ResultadoPublicacao> {
  const { data: post, error } = await admin.from('prod_marketing_posts').select('*').eq('id', postId).maybeSingle();
  if (error || !post) return { ok: false, error: 'Post não encontrado.' };

  const videoUrl: string | null = post.video_url ?? null;
  const imagens: string[] = Array.isArray(post.imagens) ? post.imagens.filter((u: unknown) => typeof u === 'string' && u) : [];
  const imagemPrincipal: string | undefined = imagens[0];
  // Com 2+ imagens (e sem vídeo) sai como carrossel.
  const carrossel = !videoUrl && imagens.length > 1;
  if (!videoUrl && !imagemPrincipal) return { ok: false, error: 'Post sem imagem nem vídeo.' };

  const perfis: PerfilMarca[] = Array.isArray(post.perfis) && post.perfis.length
    ? (post.perfis as unknown[]).filter(ehPerfilMarca)
    : [PERFIL_PRINCIPAL];
  if (perfis.length === 0) return { ok: false, error: 'Post sem perfis válidos.' };

  const querFacebook = post.canal === 'facebook' || post.canal === 'ambos';
  const querInstagram = post.canal === 'instagram' || post.canal === 'ambos';

  // Estado atual de cada perfil (o que já saiu numa tentativa anterior não se repete).
  const outros: Record<string, PublicacaoPerfil> = { ...(post.publicacoes_perfis ?? {}) };
  const estado = new Map<PerfilMarca, PublicacaoPerfil>();
  for (const perfil of perfis) {
    estado.set(perfil, perfil === PERFIL_PRINCIPAL
      ? { meta_post_id: post.meta_post_id, meta_post_id_ig: post.meta_post_id_ig, meta_container_ig: post.meta_container_ig }
      : { ...(outros[perfil] ?? {}) });
  }

  // Grava na BD o estado de um perfil (colunas próprias na PP3D, JSON nos outros).
  async function gravarPerfil(perfil: PerfilMarca, extra: Record<string, unknown> = {}) {
    const e = estado.get(perfil)!;
    let campos: Record<string, unknown>;
    if (perfil === PERFIL_PRINCIPAL) {
      campos = { meta_post_id: e.meta_post_id ?? null, meta_post_id_ig: e.meta_post_id_ig ?? null, meta_container_ig: e.meta_container_ig ?? null };
    } else {
      outros[perfil] = { ...e };
      campos = { publicacoes_perfis: { ...outros } };
    }
    await admin.from('prod_marketing_posts').update({ ...campos, ...extra }).eq('id', postId);
  }

  const erros: string[] = [];
  const pendentes: string[] = [];
  const publicadosAgora: string[] = [];

  for (const perfil of perfis) {
    const e = estado.get(perfil)!;
    const legenda: string = (post.legendas_perfis?.[perfil] as string | undefined)?.trim() || post.legenda;
    let pendente = false;

    try {
      if (querFacebook && !e.meta_post_id) {
        e.meta_post_id = videoUrl
          ? (await publicarReelFacebook(legenda, videoUrl, perfil)).videoId
          : carrossel
            ? (await publicarFacebookCarrossel(legenda, imagens, perfil)).postId
            : (await publicarFacebook(legenda, imagemPrincipal!, perfil)).postId;
        await gravarPerfil(perfil);
      }

      if (querInstagram && !e.meta_post_id_ig) {
        if (videoUrl) {
          if (!e.meta_container_ig) {
            e.meta_container_ig = (await criarContainerReelInstagram(legenda, videoUrl, perfil)).containerId;
            // Guardar já: se o pedido acabar a meio, o próximo ciclo reaproveita este container.
            await gravarPerfil(perfil);
          }
          const st = await estadoContainerInstagram(e.meta_container_ig, undefined, perfil);
          if (st === 'a_processar') {
            pendente = true;
          } else {
            // 'publicado' só acontece se uma tentativa anterior publicou mas não chegou a gravar o ID.
            e.meta_post_id_ig = st === 'publicado' ? e.meta_container_ig : (await publicarContainerInstagram(e.meta_container_ig, perfil)).mediaId;
          }
        } else {
          e.meta_post_id_ig = carrossel
            ? (await publicarInstagramCarrossel(legenda, imagens, perfil)).mediaId
            : (await publicarInstagram(legenda, imagemPrincipal!, perfil)).mediaId;
        }
      }

      e.erro = null;
      if (pendente) pendentes.push(nomePerfil(perfil));
      else { e.publicado_em = e.publicado_em ?? new Date().toISOString(); publicadosAgora.push(nomePerfil(perfil)); }
    } catch (err) {
      const msg = err instanceof MetaApiError ? err.message : 'Erro desconhecido ao publicar.';
      e.erro = msg;
      // Um container de Reel com erro não serve para nova tentativa: limpa-se.
      if (videoUrl && !e.meta_post_id_ig) e.meta_container_ig = null;
      erros.push(perfis.length > 1 ? `${nomePerfil(perfil)}: ${msg}` : msg);
    }
    await gravarPerfil(perfil);
  }

  const agora = new Date().toISOString();

  if (erros.length) {
    // Guarda-se o que já saiu, para a próxima tentativa só repetir o que falhou.
    const ok = publicadosAgora.length ? ` (já saiu em: ${publicadosAgora.join(', ')})` : '';
    const msg = erros.join(' · ') + ok;
    await admin.from('prod_marketing_posts').update({ estado: 'falhou', erro: msg, updated_at: agora }).eq('id', postId);
    return { ok: false, error: msg };
  }

  if (pendentes.length) {
    // Fica agendado com a hora já passada: o próximo ciclo do cron volta a verificar e publica.
    await admin.from('prod_marketing_posts').update({
      estado: 'agendado',
      agendado_para: post.agendado_para ?? agora,
      erro: null,
      updated_at: agora,
    }).eq('id', postId);
    return {
      ok: false,
      pendente: true,
      error: `O Instagram (${pendentes.join(', ')}) ainda está a processar o vídeo; o Reel é publicado no próximo ciclo automático (até 30 min).`,
    };
  }

  const { data: atualizado } = await admin
    .from('prod_marketing_posts')
    .update({ estado: 'publicado', publicado_em: post.publicado_em ?? agora, erro: null, updated_at: agora })
    .eq('id', postId)
    .select()
    .single();

  return { ok: true, post: atualizado };
}
