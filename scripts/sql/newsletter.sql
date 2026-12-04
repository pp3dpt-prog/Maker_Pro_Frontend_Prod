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
