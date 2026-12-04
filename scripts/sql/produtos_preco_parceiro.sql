-- Preço de parceiro fixo por produto (opcional). Vazio = PVP − desconto % do parceiro. Já aplicado.
alter table public.prod_loja_produtos add column if not exists preco_parceiro_cents integer check (preco_parceiro_cents is null or preco_parceiro_cents >= 0);
