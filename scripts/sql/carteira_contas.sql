-- ============================================================================
-- Carteira: contas (principal + investimentos/poupança), saldo inicial e transferências.
-- Conta principal = saldo inicial + recebido − despesas pagas (desde a data) ± transferências.
-- Outras contas  = saldo inicial ± transferências (juros/rendimentos = transferência vinda de "exterior").
-- Já aplicado. Idempotente.
-- ============================================================================
create table if not exists public.prod_carteira_contas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'principal' check (tipo in ('principal', 'poupanca')),
  saldo_inicial_cents integer not null default 0,
  saldo_inicial_data date not null default current_date,
  notas text,
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz default now()
);
create unique index if not exists prod_carteira_contas_uma_principal on public.prod_carteira_contas(tipo) where tipo = 'principal';

create table if not exists public.prod_carteira_transferencias (
  id uuid primary key default gen_random_uuid(),
  data date not null default current_date,
  de_conta_id uuid references public.prod_carteira_contas(id) on delete cascade,   -- null = vem de fora (ex.: juros)
  para_conta_id uuid references public.prod_carteira_contas(id) on delete cascade, -- null = sai para fora (ex.: levantamento)
  valor_cents integer not null check (valor_cents > 0),
  descricao text,
  created_at timestamptz default now(),
  check (de_conta_id is not null or para_conta_id is not null),
  check (de_conta_id is distinct from para_conta_id)
);

alter table public.prod_carteira_contas enable row level security;
alter table public.prod_carteira_transferencias enable row level security;
drop policy if exists carteira_contas_admin on public.prod_carteira_contas;
create policy carteira_contas_admin on public.prod_carteira_contas for all
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists carteira_transf_admin on public.prod_carteira_transferencias;
create policy carteira_transf_admin on public.prod_carteira_transferencias for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

insert into public.prod_carteira_contas (nome, tipo, ordem)
select 'Conta principal', 'principal', 0 where not exists (select 1 from public.prod_carteira_contas where tipo = 'principal');
insert into public.prod_carteira_contas (nome, tipo, ordem)
select 'Investimentos e poupança', 'poupanca', 1 where not exists (select 1 from public.prod_carteira_contas where tipo = 'poupanca');
