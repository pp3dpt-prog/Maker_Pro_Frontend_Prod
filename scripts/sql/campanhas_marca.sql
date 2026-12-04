-- Campanhas: marca (remetente e reply-to do email). PP3D → geral@pp3d.pt / pp3d.pt@gmail.com,
-- PPtronica → pptronica@pp3d.pt / pptronica@gmail.com. Idempotente. (Já aplicado.)
alter table public.prod_campanhas add column if not exists marca text not null default 'pp3d';
do $$ begin
  alter table public.prod_campanhas add constraint prod_campanhas_marca_chk check (marca in ('pp3d','pptronica'));
exception when duplicate_object then null; end $$;
