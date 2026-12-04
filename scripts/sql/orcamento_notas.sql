-- Pedidos de orçamento: notas datadas com anexos (fotos, PDF…) e envio ao cliente.
-- Acesso só pelas rotas de admin (service role): RLS ligado e sem políticas. Idempotente. (Já aplicado.)
create table if not exists public.prod_orcamento_notas (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.prod_pedidos_orcamento(id) on delete cascade,
  texto text not null default '',
  anexos jsonb not null default '[]'::jsonb,   -- [{ path, nome, tipo, tamanho }]
  enviado_em timestamptz,                      -- quando foi enviada ao cliente (null = nota interna)
  enviado_para text,
  criado_em timestamptz not null default now()
);
create index if not exists prod_orcamento_notas_pedido_idx on public.prod_orcamento_notas (pedido_id, criado_em);
alter table public.prod_orcamento_notas enable row level security;

-- Bucket privado para os anexos (caminho: <pedido_id>/<uuid>-<nome>)
insert into storage.buckets (id, name, public, file_size_limit)
values ('orcamentos_anexos', 'orcamentos_anexos', false, 52428800)
on conflict (id) do nothing;

-- Notas visíveis no dashboard do cliente (as enviadas por email passam a visíveis). (Já aplicado.)
alter table public.prod_orcamento_notas add column if not exists visivel_cliente boolean not null default false;
update public.prod_orcamento_notas set visivel_cliente = true where enviado_em is not null;
