-- Carteira: saldo inicial (dinheiro com que a carteira começa) e data a partir da qual conta.
-- Dinheiro em caixa = saldo inicial + recebido − despesas pagas desde essa data. Já aplicado.
create table if not exists public.prod_carteira_config (
  id integer primary key default 1 check (id = 1),
  saldo_inicial_cents integer not null default 0,
  saldo_inicial_data date not null default current_date,
  notas text,
  updated_at timestamptz default now()
);
alter table public.prod_carteira_config enable row level security;
drop policy if exists carteira_config_admin on public.prod_carteira_config;
create policy carteira_config_admin on public.prod_carteira_config for all
  using ((select public.is_admin())) with check ((select public.is_admin()));
