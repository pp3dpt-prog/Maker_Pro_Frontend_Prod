-- ============================================================================
-- Apagar registos de teste / feitos por engano (só admin). Idempotente.
-- ============================================================================

-- Encomenda da loja ou de parceiro: apaga itens, pagamentos de parceiro, movimentos de
-- inventário (o stock dos artigos volta automaticamente) e o estado na carteira.
-- p_repor_stock: devolve ao stock dos produtos/variantes as quantidades, se a encomenda
-- já as tinha descontado (loja paga/enviada/entregue, ou parceiro com pagamento).
create or replace function public.apagar_encomenda_loja(p_id uuid, p_repor_stock boolean default true)
returns text language plpgsql security definer set search_path = public as $$
declare e record; descontou boolean;
begin
  if not public.is_admin() then raise exception 'Sem permissão'; end if;
  select * into e from prod_loja_encomendas where id = p_id;
  if e is null then raise exception 'Encomenda não encontrada'; end if;

  descontou := case when e.revendedor_id is not null then e.pago_em is not null
                    else e.estado in ('pago', 'enviado', 'entregue') end;
  if p_repor_stock and descontou then
    update prod_loja_variantes v set stock = coalesce(v.stock, 0) + it.quantidade
      from prod_loja_encomenda_itens it where it.encomenda_id = p_id and it.variante_id = v.id;
    update prod_loja_produtos p set stock = coalesce(p.stock, 0) + t.q, updated_at = now()
      from (select produto_id, sum(quantidade) q from prod_loja_encomenda_itens
             where encomenda_id = p_id and variante_id is null and produto_id is not null group by produto_id) t
     where p.id = t.produto_id;
  end if;

  delete from prod_carteira where origem = 'loja' and origem_id = p_id;
  delete from prod_loja_encomendas where id = p_id;   -- itens, movimentos e pagamentos de parceiro em cascata
  return e.fatura_path;                              -- ficheiro da fatura (para apagar do storage)
end $$;

-- Encomenda a fornecedor: se já foi recebida, retira primeiro o stock e as despesas criadas.
create or replace function public.apagar_encomenda_fornecedor(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Sem permissão'; end if;
  if exists (select 1 from prod_inv_encomendas where id = p_id and estado = 'recebida') then
    perform public.anular_rececao_fornecedor(p_id);
  end if;
  delete from prod_inv_encomendas where id = p_id;
end $$;

revoke all on function public.apagar_encomenda_loja(uuid, boolean) from public, anon;
revoke all on function public.apagar_encomenda_fornecedor(uuid) from public, anon;
grant execute on function public.apagar_encomenda_loja(uuid, boolean) to authenticated;
grant execute on function public.apagar_encomenda_fornecedor(uuid) to authenticated;

-- prod_pagamentos já tem a política pagamentos_admin_all (o admin pode apagar).
