-- ============================================================================
-- Módulo Marketing — vários perfis de marca (PP3D + PPtronica)
-- Correr no Supabase SQL Editor (idempotente).
-- ============================================================================

-- Perfis onde o post é publicado. Os posts antigos ficam só na PP3D.
alter table public.prod_marketing_posts add column if not exists perfis text[] not null default '{pp3d}';

-- IDs da Meta e erro de cada perfil que não é o principal:
--   { "pptronica": { "meta_post_id": "...", "meta_post_id_ig": "...", "meta_container_ig": null, "erro": null, "publicado_em": "..." } }
-- Os da PP3D continuam em meta_post_id / meta_post_id_ig / meta_container_ig.
alter table public.prod_marketing_posts add column if not exists publicacoes_perfis jsonb not null default '{}';

-- Texto diferente por perfil (opcional): { "pptronica": "..." }. Sem entrada, usa-se a legenda.
alter table public.prod_marketing_posts add column if not exists legendas_perfis jsonb not null default '{}';
