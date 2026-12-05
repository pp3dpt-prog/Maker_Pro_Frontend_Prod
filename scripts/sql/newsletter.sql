-- Newsletter de makers: subscritores (formulário com double opt-in, e cancelamentos de quem tem conta)
-- e edições geradas automaticamente (rascunho semanal → o admin revê e envia).
-- Acesso só pelas rotas do servidor (service role): RLS ligado e sem políticas. Idempotente. (Já aplicado.)

create table if not exists public.prod_newsletter_subscritores (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  nome text,
  lista text not null default 'makers',
  estado text not null default 'pendente' check (estado in ('pendente', 'ativo', 'cancelado')),
  token uuid not null default gen_random_uuid(),       -- link de confirmação
  origem text,                                          -- 'formulario' | 'conta' (cancelamento de quem tem conta)
  consentimento_em timestamptz,
  confirmado_em timestamptz,
  cancelado_em timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists prod_newsletter_subscritores_email_lista on public.prod_newsletter_subscritores (lower(email), lista);
alter table public.prod_newsletter_subscritores enable row level security;

create table if not exists public.prod_newsletter_edicoes (
  id uuid primary key default gen_random_uuid(),
  lista text not null default 'makers',
  semana text,                                          -- ex.: 2026-W49 (uma edição automática por semana)
  assunto text not null default '',
  preheader text,
  secoes jsonb not null default '[]'::jsonb,            -- [{ tipo, titulo, texto, itens?: [{nome, texto, url, imagem}], fontes?: [{titulo, url}] }]
  estado text not null default 'rascunho' check (estado in ('rascunho', 'enviada', 'descartada')),
  destinos text[],                                      -- listas para onde foi enviada
  enviados integer,
  enviada_em timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists prod_newsletter_edicoes_semana on public.prod_newsletter_edicoes (lista, semana) where semana is not null;
alter table public.prod_newsletter_edicoes enable row level security;

-- Fila de envio (limite diário; o resto segue nos dias seguintes pelo cron /api/cron/newsletter-fila). (Já aplicado.)
create table if not exists public.prod_newsletter_envios (
  id uuid primary key default gen_random_uuid(),
  edicao_id uuid not null references public.prod_newsletter_edicoes(id) on delete cascade,
  email text not null,
  estado text not null default 'pendente' check (estado in ('pendente', 'enviado', 'erro')),
  erro text,
  enviado_em timestamptz,
  created_at timestamptz not null default now(),
  unique (edicao_id, email)
);
create index if not exists prod_newsletter_envios_pendentes on public.prod_newsletter_envios (estado, created_at);
create index if not exists prod_newsletter_envios_enviado_em on public.prod_newsletter_envios (enviado_em);
alter table public.prod_newsletter_envios enable row level security;
alter table public.prod_newsletter_edicoes drop constraint if exists prod_newsletter_edicoes_estado_check;
alter table public.prod_newsletter_edicoes add constraint prod_newsletter_edicoes_estado_check check (estado in ('rascunho', 'a_enviar', 'enviada', 'descartada'));
alter table public.prod_newsletter_edicoes add column if not exists total integer;

-- Oferta da newsletter: código único por subscritor (1 mês de Plano Fundador Pro). (Já aplicado.)
alter table public.prod_newsletter_subscritores add column if not exists oferta_codigo text;
-- resgatar_codigo(): códigos com notas 'newsletter:%' só podem ser usados uma vez por conta
-- (ver a definição atual da função no Supabase).
