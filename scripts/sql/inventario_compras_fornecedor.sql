-- ============================================================================
-- Inventário: encomendas a fornecedores, custo por unidade à mão,
-- canais de venda (direta = loja, indireta = parceiros) e produto da loja ligado.
-- Correr no Supabase SQL Editor. Idempotente.
-- ============================================================================

-- ── Artigos ─────────────────────────────────────────────────────────────────
alter table public.prod_inv_artigos add column if not exists custo_manual_cents numeric;          -- custo/unidade à mão (vazio = média das compras)
alter table public.prod_inv_artigos add column if not exists venda_direta boolean not null default false;   -- vende na loja
alter table public.prod_inv_artigos add column if not exists venda_indireta boolean not null default false; -- vende a parceiros
alter table public.prod_inv_artigos add column if not exists produto_id uuid references public.prod_loja_produtos(id) on delete set null;
-- nova categoria para peças/produtos comprados para revender
alter table public.prod_inv_artigos drop constraint if exists prod_inv_artigos_categoria_check;
alter table public.prod_inv_artigos add constraint prod_inv_artigos_categoria_check
  check (categoria in ('filamento', 'tinta', 'material', 'embalagem', 'ferramenta', 'produto', 'outro'));

-- ── Encomendas a fornecedores ───────────────────────────────────────────────
create table if not exists public.prod_inv_encomendas (
  id uuid primary key default gen_random_uuid(),
  fornecedor text not null,
  referencia text,                              -- nº da encomenda no fornecedor
  data date not null default current_date,
  estado text not null default 'encomendada' check (estado in ('encomendada', 'recebida', 'cancelada')),
  recebida_em date,
  portes_cents integer not null default 0,      -- repartidos pelas linhas ao receber
  pago boolean not null default false,
  pago_em date,
  fatura_estado text not null default 'por_faturar' check (fatura_estado in ('por_faturar', 'emitida', 'sem_fatura')),
  fatura_numero text,
  notas text,
  created_at timestamptz default now()
);

create table if not exists public.prod_inv_encomenda_linhas (
  id uuid primary key default gen_random_uuid(),
  encomenda_id uuid not null references public.prod_inv_encomendas(id) on delete cascade,
  artigo_id uuid references public.prod_inv_artigos(id) on delete set null, -- null = despesa sem stock (ex.: ferramenta)
  descricao text,
  categoria text,                               -- para linhas sem artigo (categoria da despesa)
  quantidade numeric not null check (quantidade > 0),
  total_cents integer not null check (total_cents >= 0),
  ordem integer not null default 0
);
create index if not exists prod_inv_enc_linhas_enc_idx on public.prod_inv_encomenda_linhas(encomenda_id);

alter table public.prod_inv_movimentos add column if not exists fornecedor_encomenda_id uuid references public.prod_inv_encomendas(id) on delete set null;
alter table public.prod_carteira add column if not exists fornecedor_encomenda_id uuid references public.prod_inv_encomendas(id) on delete set null;

alter table public.prod_inv_encomendas enable row level security;
alter table public.prod_inv_encomenda_linhas enable row level security;
drop policy if exists inv_encomendas_admin on public.prod_inv_encomendas;
create policy inv_encomendas_admin on public.prod_inv_encomendas for all
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists inv_enc_linhas_admin on public.prod_inv_encomenda_linhas;
create policy inv_enc_linhas_admin on public.prod_inv_encomenda_linhas for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ── Vista de stock: custo à mão tem prioridade; novas colunas no fim ─────────
create or replace view public.prod_inv_stock as
 select a.id, a.nome, a.categoria, a.marca, a.tipo_material, a.cor, a.unidade, a.stock_minimo,
    a.preco_venda_cents, a.revenda, a.notas, a.ativo, a.created_at, a.stock_aviso, a.qtd_encomenda,
    a.fornecedor, a.link_compra,
    coalesce(sum(case m.tipo when 'compra' then m.quantidade when 'ajuste' then m.quantidade else - m.quantidade end), 0::numeric) as stock,
    coalesce(sum(m.quantidade) filter (where m.tipo = 'compra'), 0::numeric) as comprado_qtd,
    coalesce(sum(m.valor_cents) filter (where m.tipo = 'compra'), 0::bigint) as comprado_cents,
    coalesce(a.custo_manual_cents,
      case when coalesce(sum(m.quantidade) filter (where m.tipo = 'compra'), 0) > 0
        then sum(m.valor_cents) filter (where m.tipo = 'compra')::numeric / sum(m.quantidade) filter (where m.tipo = 'compra')
      end) as custo_unit_cents,
    coalesce(sum(m.quantidade) filter (where m.tipo = 'venda'), 0::numeric) as vendido_qtd,
    coalesce(sum(m.valor_cents) filter (where m.tipo = 'venda'), 0::bigint) as vendido_cents,
    coalesce(sum(m.quantidade) filter (where m.tipo = 'uso_proprio'), 0::numeric) as uso_proprio_qtd,
    coalesce(sum(m.quantidade) filter (where m.tipo = 'producao'), 0::numeric) as producao_qtd,
    coalesce(sum(m.quantidade) filter (where m.tipo = 'perda'), 0::numeric) as perda_qtd,
    max(m.data) filter (where m.tipo = 'compra') as ultima_compra,
    a.custo_manual_cents, a.venda_direta, a.venda_indireta, a.produto_id,
    case when coalesce(sum(m.quantidade) filter (where m.tipo = 'compra'), 0) > 0
      then sum(m.valor_cents) filter (where m.tipo = 'compra')::numeric / sum(m.quantidade) filter (where m.tipo = 'compra')
    end as custo_compras_cents
   from public.prod_inv_artigos a
   left join public.prod_inv_movimentos m on m.artigo_id = a.id
  group by a.id;

-- ── Receber uma encomenda: stock + despesas (atómico) ───────────────────────
-- Linhas com artigo → movimento 'compra' (portes repartidos pelo valor); se o artigo
-- estiver ligado a um produto da loja, soma a quantidade ao stock desse produto.
-- Linhas sem artigo → despesa manual na carteira.
create or replace function public.receber_encomenda_fornecedor(p_id uuid, p_data date default current_date)
returns void language plpgsql security definer set search_path = public as $$
declare
  e record; l record; soma integer; extra integer; restante integer; n integer; i integer := 0;
begin
  if not public.is_admin() then raise exception 'Sem permissão'; end if;
  select * into e from prod_inv_encomendas where id = p_id for update;
  if e is null then raise exception 'Encomenda não encontrada'; end if;
  if e.estado <> 'encomendada' then raise exception 'A encomenda já foi recebida ou cancelada'; end if;

  select coalesce(sum(total_cents), 0), count(*) into soma, n from prod_inv_encomenda_linhas where encomenda_id = p_id;
  restante := coalesce(e.portes_cents, 0);

  for l in select * from prod_inv_encomenda_linhas where encomenda_id = p_id order by ordem, id loop
    i := i + 1;
    extra := case when i = n then restante
                  when soma > 0 then round(e.portes_cents::numeric * l.total_cents / soma)
                  else round(e.portes_cents::numeric / n) end;
    restante := restante - extra;
    if l.artigo_id is not null then
      insert into prod_inv_movimentos (artigo_id, data, tipo, quantidade, valor_cents, entidade, pago, pago_em,
                                       fatura_estado, fatura_numero, notas, fornecedor_encomenda_id)
      values (l.artigo_id, p_data, 'compra', l.quantidade, l.total_cents + extra, e.fornecedor, e.pago, e.pago_em,
              e.fatura_estado, e.fatura_numero,
              concat_ws(' · ', 'Encomenda ' || coalesce(e.referencia, to_char(e.data, 'DD/MM/YYYY')), l.descricao), p_id);
      update prod_loja_produtos p set stock = coalesce(p.stock, 0) + floor(l.quantidade)::int, updated_at = now()
        from prod_inv_artigos a where a.id = l.artigo_id and a.produto_id = p.id;
    else
      insert into prod_carteira (origem, tipo, data, entidade, descricao, categoria, valor_cents, recebido, recebido_em,
                                 fatura_estado, fatura_numero, fornecedor_encomenda_id)
      values ('manual', 'despesa', p_data, e.fornecedor, coalesce(l.descricao, 'Compra'), coalesce(l.categoria, 'outro'),
              l.total_cents + extra, e.pago, e.pago_em, e.fatura_estado, e.fatura_numero, p_id);
    end if;
  end loop;

  update prod_inv_encomendas set estado = 'recebida', recebida_em = p_data where id = p_id;
end $$;

-- Anular a receção (engano): retira o stock e as despesas criadas
create or replace function public.anular_rececao_fornecedor(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Sem permissão'; end if;
  update prod_loja_produtos p set stock = greatest(0, coalesce(p.stock, 0) - floor(m.quantidade)::int), updated_at = now()
    from prod_inv_movimentos m join prod_inv_artigos a on a.id = m.artigo_id
   where m.fornecedor_encomenda_id = p_id and m.tipo = 'compra' and a.produto_id = p.id;
  delete from prod_inv_movimentos where fornecedor_encomenda_id = p_id;
  delete from prod_carteira where fornecedor_encomenda_id = p_id;
  update prod_inv_encomendas set estado = 'encomendada', recebida_em = null where id = p_id;
end $$;

revoke all on function public.receber_encomenda_fornecedor(uuid, date) from public, anon;
revoke all on function public.anular_rececao_fornecedor(uuid) from public, anon;
grant execute on function public.receber_encomenda_fornecedor(uuid, date) to authenticated;
grant execute on function public.anular_rececao_fornecedor(uuid) to authenticated;

-- ── Baixa de stock pelas encomendas: também encomendas de parceiro ───────────
-- (parceiro: 'enviada' / 'entregue' descontam; 'cancelada' anula)
create or replace function public.prod_inv_baixa_encomenda()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  pagos text[] := array['pago','enviado','entregue','enviada'];
begin
  if new.estado = any(pagos) and (tg_op = 'INSERT' or not (old.estado = any(pagos)))
     and not exists (select 1 from prod_inv_movimentos where encomenda_id = new.id) then
    insert into prod_inv_movimentos (artigo_id, data, tipo, quantidade, valor_cents, entidade, pago, pago_em, fatura_estado, notas, encomenda_id)
    select l.artigo_id, current_date, l.modo, l.quantidade * it.quantidade,
           case when l.modo = 'venda' then coalesce(it.preco_cents, 0) * it.quantidade end,
           new.morada_envio->>'nome', true, current_date, 'sem_fatura',
           'Encomenda #' || new.numero || ' · ' || it.nome, new.id
    from prod_loja_encomenda_itens it
    join prod_inv_ligacoes l on l.produto_id = it.produto_id
     and (l.variante_id is null or l.variante_id = it.variante_id)
    where it.encomenda_id = new.id;
  elsif tg_op = 'UPDATE' and new.estado in ('cancelado', 'cancelada') and old.estado not in ('cancelado', 'cancelada') then
    delete from prod_inv_movimentos where encomenda_id = new.id;
  end if;
  return new;
end $function$;
