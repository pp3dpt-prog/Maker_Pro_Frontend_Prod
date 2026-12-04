-- ============================================================================
-- Ficheiros partilhados com Parceiros/Revendedores (tipo_utilizador = 'revendedor')
-- Nos dois sentidos:
--   * o parceiro envia ficheiros à pp3d (logótipos, imagens, PDFs, STL…)
--   * o admin envia ficheiros a um parceiro (parceiro_id) ou a todos (parceiro_id null)
-- Os ficheiros ficam num bucket PRIVADO; todo o acesso passa pelas rotas
-- /api/parceiros/ficheiros (service role), que verificam quem pode ver o quê.
-- Idempotente.
-- ============================================================================

create table if not exists public.prod_parceiros_ficheiros (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid references auth.users(id) on delete cascade, -- null = para todos os parceiros
  enviado_por uuid references auth.users(id) on delete set null,
  origem text not null check (origem in ('parceiro', 'admin')),
  nome text not null,
  descricao text,
  path text not null unique,
  tamanho bigint,
  tipo_mime text,
  created_at timestamptz default now()
);

create index if not exists idx_parceiros_ficheiros_parceiro on public.prod_parceiros_ficheiros(parceiro_id, created_at desc);

-- RLS ligado sem políticas: o browser não lê a tabela diretamente.
alter table public.prod_parceiros_ficheiros enable row level security;

-- Bucket privado, 50 MB por ficheiro (limite do plano gratuito)
insert into storage.buckets (id, name, public, file_size_limit)
values ('parceiros_ficheiros', 'parceiros_ficheiros', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;
