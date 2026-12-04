-- ============================================================================
-- Revendedores — ciclo da encomenda, fatura, envio previsto, propostas e rascunhos.
-- Correr no Supabase SQL Editor depois de revendedores_modulo.sql. Idempotente.
--
-- Estados das encomendas de parceiro (prod_loja_encomendas.estado quando revendedor_id não é null):
--   proposta → proposta_respondida → (aceite) submetida | pendente (pronto pagamento, a aguardar Stripe)
--   submetida → rececionada → faturada → em_preparacao → enviada → entregue
--   suspensa (com motivo) e cancelada a qualquer momento.
-- O prazo de pagamento conta a partir do estado "enviada" (data_envio + prazo).
-- ============================================================================

alter table public.prod_loja_encomendas add column if not exists estado_motivo text;          -- motivo da suspensão/cancelamento
alter table public.prod_loja_encomendas add column if not exists estado_atualizado_em timestamptz;
alter table public.prod_loja_encomendas add column if not exists envio_previsto date;         -- prazo estimado até ao envio
alter table public.prod_loja_encomendas add column if not exists data_envio timestamptz;      -- quando passou a "enviada"
alter table public.prod_loja_encomendas add column if not exists pago_em timestamptz;
alter table public.prod_loja_encomendas add column if not exists fatura_path text;            -- bucket parceiros_ficheiros
alter table public.prod_loja_encomendas add column if not exists fatura_nome text;
alter table public.prod_loja_encomendas add column if not exists mensagens jsonb not null default '[]'; -- [{de, texto, em}]

-- Rascunhos de encomenda do parceiro (guardar e continuar depois)
create table if not exists public.prod_parceiros_rascunhos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  dados jsonb not null,   -- { linhas, codigo, prazo, morada, nif, notas }
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_parceiros_rascunhos_user on public.prod_parceiros_rascunhos(user_id, updated_at desc);
alter table public.prod_parceiros_rascunhos enable row level security; -- só via API (service role)
