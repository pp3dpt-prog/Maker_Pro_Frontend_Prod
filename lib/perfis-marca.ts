// Perfis de marca onde o Marketing publica (Instagram + Página de Facebook de cada marca).
// Ficheiro sem segredos: pode ser importado no browser. As credenciais de cada perfil
// ficam nas env vars (ver lib/meta.ts e .env.example).

export const PERFIS_MARCA = [
  { id: 'pp3d', nome: 'PP3D' },
  { id: 'pptronica', nome: 'PPtronica' },
] as const;

export type PerfilMarca = (typeof PERFIS_MARCA)[number]['id'];

export const PERFIL_PRINCIPAL: PerfilMarca = 'pp3d';

export function ehPerfilMarca(v: unknown): v is PerfilMarca {
  return PERFIS_MARCA.some(p => p.id === v);
}

export function nomePerfil(id: string): string {
  return PERFIS_MARCA.find(p => p.id === id)?.nome ?? id;
}

/** Resultado da publicação num perfil que não é o principal (guardado em publicacoes_perfis). */
export interface PublicacaoPerfil {
  meta_post_id?: string | null;      // Facebook (post ou video_id do Reel)
  meta_post_id_ig?: string | null;   // Instagram (media id)
  meta_container_ig?: string | null; // container do Reel no Instagram enquanto processa
  erro?: string | null;
  publicado_em?: string | null;
}
