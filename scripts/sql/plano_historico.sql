-- Histórico de alterações do Plano anual (/admin/plano).
-- Cada alteração a prod_plano_itens, prod_plano_anos e prod_plano_revisoes fica registada
-- automaticamente (por trigger): quem, quando, o quê, valor antes e depois.
-- Idempotente: pode ser corrido mais do que uma vez.

create table if not exists public.prod_plano_historico (
  id          bigserial primary key,
  ano         integer not null,
  tabela      text not null check (tabela in ('item','ano','revisao')),
  registo_id  text,
  seccao      text,
  nome        text,
  acao        text not null check (acao in ('criado','alterado','apagado')),
  campo       text,
  antes       text,
  depois      text,
  user_id     uuid default auth.uid(),
  user_email  text,
  criado_em   timestamptz not null default now()
);
create index if not exists prod_plano_historico_ano_idx on public.prod_plano_historico (ano, criado_em desc);

alter table public.prod_plano_historico enable row level security;
drop policy if exists "plano_historico_admin_ler" on public.prod_plano_historico;
create policy "plano_historico_admin_ler" on public.prod_plano_historico
  for select using ((select public.is_admin()));
-- Sem políticas de escrita: só os triggers (security definer) escrevem; ninguém edita nem apaga o registo.

create or replace function public.plano_registar()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_tab   text := case tg_table_name when 'prod_plano_itens' then 'item'
                                     when 'prod_plano_anos' then 'ano' else 'revisao' end;
  v_email text := coalesce(auth.jwt() ->> 'email', (select email from public.prod_perfis where id = auth.uid()));
  v_old   jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new   jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row   jsonb := coalesce(v_new, v_old);
  v_nome  text  := case v_tab when 'item' then v_row ->> 'nome'
                              when 'ano' then v_row ->> 'titulo'
                              else 'Revisão de ' || (v_row ->> 'data') end;
  k text;
begin
  if tg_op = 'INSERT' then
    insert into prod_plano_historico (ano, tabela, registo_id, seccao, nome, acao, user_email)
    values ((v_row ->> 'ano')::int, v_tab, v_row ->> 'id', v_row ->> 'seccao', v_nome, 'criado', v_email);
  elsif tg_op = 'DELETE' then
    insert into prod_plano_historico (ano, tabela, registo_id, seccao, nome, acao, antes, user_email)
    values ((v_row ->> 'ano')::int, v_tab, v_row ->> 'id', v_row ->> 'seccao', v_nome, 'apagado',
            case v_tab when 'revisao' then v_row ->> 'texto' else null end, v_email);
  else
    for k in select jsonb_object_keys(v_new) loop
      continue when k in ('id','ano','atualizado_em','criado_em');
      if (v_old -> k) is distinct from (v_new -> k) then
        insert into prod_plano_historico (ano, tabela, registo_id, seccao, nome, acao, campo, antes, depois, user_email)
        values ((v_row ->> 'ano')::int, v_tab, coalesce(v_row ->> 'id', v_row ->> 'ano'), v_row ->> 'seccao', v_nome,
                'alterado', k, v_old ->> k, v_new ->> k, v_email);
      end if;
    end loop;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists plano_itens_historico on public.prod_plano_itens;
create trigger plano_itens_historico after insert or update or delete on public.prod_plano_itens
  for each row execute function public.plano_registar();

drop trigger if exists plano_anos_historico on public.prod_plano_anos;
create trigger plano_anos_historico after insert or update on public.prod_plano_anos
  for each row execute function public.plano_registar();

drop trigger if exists plano_revisoes_historico on public.prod_plano_revisoes;
create trigger plano_revisoes_historico after insert or update or delete on public.prod_plano_revisoes
  for each row execute function public.plano_registar();
