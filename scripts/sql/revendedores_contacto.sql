-- Pessoa de contacto de cada Parceiro/Revendedor (nome, telefone, email, morada).
alter table public.prod_revendedores add column if not exists contacto jsonb;
alter table public.prod_revendedores add column if not exists faturacao jsonb; -- { usar: 'envio'|'contacto'|'outra', ... }
