-- Encomendas de parceiros: produtos em que o parceiro indica um texto por unidade
-- (ex.: porta-chaves com nome — 12 nomes = 12 unidades). Idempotente. (Já aplicado.)
alter table public.prod_loja_produtos add column if not exists textos_por_unidade boolean not null default false;
alter table public.prod_loja_produtos add column if not exists texto_label text;   -- ex.: 'Nome', 'Número'
alter table public.prod_loja_produtos add column if not exists texto_max integer;  -- máx. de caracteres por texto
