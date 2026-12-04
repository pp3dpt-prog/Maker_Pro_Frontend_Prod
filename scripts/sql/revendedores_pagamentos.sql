-- ============================================================================
-- Revendedores — pagamentos por MB WAY e referência Multibanco (IfThenPay),
-- cartão (Stripe) e lembretes de vencimento. Idempotente.
-- ============================================================================

-- Tentativas de pagamento de encomendas de parceiro (uma encomenda pode ter várias)
create table if not exists public.prod_parceiros_pagamentos (
  id uuid primary key default gen_random_uuid(),
  encomenda_id uuid not null references public.prod_loja_encomendas(id) on delete cascade,
  metodo text not null check (metodo in ('mbway', 'multibanco')),
  order_id text not null unique,          -- id enviado ao IfThenPay (máx. 15 caracteres)
  valor_cents integer not null,
  estado text not null default 'pendente' check (estado in ('pendente', 'pago', 'falhado', 'expirado')),
  telefone text,
  transaction_id text,
  entidade text,
  referencia text,
  expira_em timestamptz,
  pago_em timestamptz,
  created_at timestamptz default now()
);
create index if not exists idx_parceiros_pagamentos_enc on public.prod_parceiros_pagamentos(encomenda_id);
create index if not exists idx_parceiros_pagamentos_pend on public.prod_parceiros_pagamentos(estado) where estado = 'pendente';
alter table public.prod_parceiros_pagamentos enable row level security; -- só via API (service role)

-- Encomendas: como foi paga e que lembretes de vencimento já seguiram
alter table public.prod_loja_encomendas add column if not exists metodo_pago text;        -- 'mbway' | 'multibanco' | 'cartao' | 'manual'
alter table public.prod_loja_encomendas add column if not exists lembretes text[] not null default '{}'; -- 'd-3', 'd0', 'd+3', 'd+7'
