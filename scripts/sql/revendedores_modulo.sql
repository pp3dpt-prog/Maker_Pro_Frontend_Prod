-- ============================================================================
-- Módulo Revendedores/Parceiros (tipo_utilizador = 'revendedor'): ficheiros, condições, encomendas, códigos
-- Correr no Supabase SQL Editor. Idempotente.
--
-- Ficheiros: só o admin carrega (catálogos, fotos…), para um parceiro (parceiro_id)
-- ou para todos (parceiro_id null); o parceiro descarrega no painel.
-- Os ficheiros ficam num bucket PRIVADO; todo o acesso passa pelas rotas
-- /api/parceiros/ficheiros (service role), que verificam quem pode ver o quê.
-- Idempotente.
-- ============================================================================

create table if not exists public.prod_parceiros_ficheiros (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid references auth.users(id) on delete cascade, -- null = para todos os parceiros
  enviado_por uuid references auth.users(id) on delete set null,
  origem text not null check (origem in ('parceiro', 'admin')),
  nome text not null,
  descricao text,
  path text not null unique,
  tamanho bigint,
  tipo_mime text,
  created_at timestamptz default now()
);

create index if not exists idx_parceiros_ficheiros_parceiro on public.prod_parceiros_ficheiros(parceiro_id, created_at desc);

-- RLS ligado sem políticas: o browser não lê a tabela diretamente.
alter table public.prod_parceiros_ficheiros enable row level security;

-- Bucket privado, 50 MB por ficheiro (limite do plano gratuito)
insert into storage.buckets (id, name, public, file_size_limit)
values ('parceiros_ficheiros', 'parceiros_ficheiros', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

-- ============================================================================
-- Encomendas de Parceiros/Revendedores
-- ============================================================================

-- Condições de cada revendedor (o admin define)
create table if not exists public.prod_revendedores (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome_loja text,
  desconto_percent numeric(5,2) not null default 0 check (desconto_percent >= 0 and desconto_percent <= 100),
  -- prazos de pagamento disponíveis: 'pronto', '15', '30', '45', '60'
  pagamentos text[] not null default '{pronto}',
  morada jsonb,      -- { nome, morada, codigo_postal, cidade, telefone }
  contacto jsonb,    -- pessoa de contacto: { nome, telefone, email, morada, codigo_postal, cidade }
  faturacao jsonb,   -- { usar: envio|contacto|outra, nome, morada, codigo_postal, cidade }
  nif text,
  notas text,
  ativo boolean not null default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.prod_revendedores enable row level security;
drop policy if exists revendedores_admin on public.prod_revendedores;
create policy revendedores_admin on public.prod_revendedores
  for all using (public.is_admin()) with check (public.is_admin());

-- Produtos: disponíveis para parceiros, exclusivos de um parceiro, código de catálogo.
-- Um produto só para parceiros (fora da loja pública) usa estado = 'parceiro'.
alter table public.prod_loja_produtos add column if not exists parceiros boolean not null default false;
alter table public.prod_loja_produtos add column if not exists parceiro_exclusivo_id uuid references auth.users(id) on delete set null;
alter table public.prod_loja_produtos add column if not exists codigo text;
create unique index if not exists idx_loja_produtos_codigo on public.prod_loja_produtos(upper(codigo)) where codigo is not null;

-- Portes das encomendas de parceiros (null = usa os portes da loja).
-- Grátis em pronto pagamento ou acima do limiar.
alter table public.prod_loja_config add column if not exists parceiros_portes_cents integer;
alter table public.prod_loja_config add column if not exists parceiros_portes_gratis_acima_cents integer default 5000;

-- Encomendas: dados do pedido do revendedor
alter table public.prod_loja_encomendas add column if not exists revendedor_id uuid references auth.users(id) on delete set null;
alter table public.prod_loja_encomendas add column if not exists prazo_pagamento text;   -- 'pronto' | '15' | '30' | '45' | '60'
alter table public.prod_loja_encomendas add column if not exists data_vencimento date;
alter table public.prod_loja_encomendas add column if not exists pvp_total_cents integer;
alter table public.prod_loja_encomendas add column if not exists notas text;
create index if not exists idx_loja_encomendas_revendedor on public.prod_loja_encomendas(revendedor_id) where revendedor_id is not null;

alter table public.prod_loja_encomenda_itens add column if not exists pvp_cents integer;
alter table public.prod_loja_encomenda_itens add column if not exists notas text;

-- Códigos / campanhas exclusivas para parceiros
create table if not exists public.prod_parceiros_codigos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null,
  descricao text,
  tipo text not null default 'percent' check (tipo in ('percent', 'valor')), -- % ou valor fixo (cêntimos)
  valor integer not null check (valor > 0),
  ambito text not null default 'pedido' check (ambito in ('pedido', 'produto')),
  produto_ids uuid[] not null default '{}',   -- ambito 'produto': a que produtos se aplica
  parceiro_ids uuid[] not null default '{}',  -- vazio = todos os parceiros
  inicio timestamptz,
  fim timestamptz,
  max_usos integer,
  usos integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz default now()
);
create unique index if not exists idx_parceiros_codigos_codigo on public.prod_parceiros_codigos(upper(codigo));
alter table public.prod_parceiros_codigos enable row level security;
drop policy if exists parceiros_codigos_admin on public.prod_parceiros_codigos;
create policy parceiros_codigos_admin on public.prod_parceiros_codigos
  for all using (public.is_admin()) with check (public.is_admin());

-- Consome um uso de forma atómica (devolve false se esgotado)
create or replace function public.usar_codigo_parceiro(p_id uuid)
returns boolean language sql security definer set search_path = public as $$
  with u as (
    update public.prod_parceiros_codigos
       set usos = usos + 1
     where id = p_id and ativo and (max_usos is null or usos < max_usos)
    returning 1
  ) select exists(select 1 from u);
$$;
revoke all on function public.usar_codigo_parceiro(uuid) from public, anon, authenticated;
