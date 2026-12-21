-- ============================================================================
-- Módulo Marketing — métricas por perfil de marca (PP3D + PPtronica)
-- Correr no Supabase SQL Editor (idempotente).
-- ============================================================================

-- Cada linha do histórico passa a dizer de que marca é. As linhas antigas são todas da PP3D.
alter table public.prod_marketing_metricas add column if not exists perfil text not null default 'pp3d';

-- Uma linha por publicação, rede e marca (antes era só publicação + rede).
alter table public.prod_marketing_metricas drop constraint if exists prod_marketing_metricas_post_id_plataforma_key;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'prod_marketing_metricas_post_plataforma_perfil_key') then
    alter table public.prod_marketing_metricas
      add constraint prod_marketing_metricas_post_plataforma_perfil_key unique (post_id, plataforma, perfil);
  end if;
end $$;
