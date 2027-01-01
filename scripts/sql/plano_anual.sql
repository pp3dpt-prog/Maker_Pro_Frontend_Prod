-- ============================================================================
-- Plano anual (PP3D + PPtronica): orçamento, objetivos, KPIs, campanhas, riscos,
-- tarefas e registo de revisões, editável em /admin/plano para ir ajustando ao
-- longo do ano. O "real" (receitas e despesas) não se guarda aqui: é lido da
-- carteira (components/admin/carteira/dados.ts).
-- Correr no Supabase SQL Editor. Idempotente (o plano de 2027 só é inserido se
-- ainda não houver linhas para esse ano).
-- ============================================================================

create table if not exists public.prod_plano_anos (
  ano integer primary key,
  titulo text not null,
  resumo text,                                  -- sumário executivo (texto livre)
  doc_url text,                                 -- documento original do plano
  atualizado_em timestamptz not null default now()
);

create table if not exists public.prod_plano_itens (
  id uuid primary key default gen_random_uuid(),
  ano integer not null references public.prod_plano_anos(ano) on delete cascade,
  seccao text not null check (seccao in ('receita', 'custo', 'marketing', 'investimento', 'objetivo', 'kpi', 'campanha', 'risco', 'tarefa')),
  marca text check (marca in ('pp3d', 'pptronica', 'ambas')),
  nome text not null default '',
  detalhe text,                                 -- base do cálculo / canais / mitigação / onde se mede
  meta numeric,                                 -- valor anual em € (custos, marketing, investimento) ou meta numérica (objetivos)
  meta_texto text,                              -- meta escrita (objetivos, KPIs)
  atual numeric,                                -- progresso atual (objetivos)
  t1 numeric, t2 numeric, t3 numeric, t4 numeric, -- receita prevista por trimestre (€)
  trimestre integer check (trimestre between 1 and 4), -- campanhas e investimento
  nivel text check (nivel in ('alto', 'medio', 'baixo')), -- riscos
  estado text check (estado in ('por_fazer', 'em_curso', 'feito', 'cancelado')),
  ordem integer not null default 0,
  atualizado_em timestamptz not null default now()
);
create index if not exists prod_plano_itens_ano_idx on public.prod_plano_itens(ano, seccao, ordem);

create table if not exists public.prod_plano_revisoes (
  id uuid primary key default gen_random_uuid(),
  ano integer not null references public.prod_plano_anos(ano) on delete cascade,
  data date not null default current_date,
  texto text not null,
  criado_em timestamptz not null default now()
);

alter table public.prod_plano_anos enable row level security;
alter table public.prod_plano_itens enable row level security;
alter table public.prod_plano_revisoes enable row level security;
drop policy if exists plano_anos_admin on public.prod_plano_anos;
create policy plano_anos_admin on public.prod_plano_anos for all
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists plano_itens_admin on public.prod_plano_itens;
create policy plano_itens_admin on public.prod_plano_itens for all
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists plano_revisoes_admin on public.prod_plano_revisoes;
create policy plano_revisoes_admin on public.prod_plano_revisoes for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ── Plano 2027 ──────────────────────────────────────────────────────────────
insert into public.prod_plano_anos (ano, titulo, resumo, doc_url)
values (
  2027,
  'Plano empresarial 2027 — PP3D e PPtronica',
  'Em 2027 a PP3D e a PPtronica propõem-se faturar 12 500 € (sem IVA) — 6 000 € na PP3D e 6 500 € na PPtronica —, partindo do ritmo registado no site em dezembro de 2026 (cerca de 300 € por mês), com 900 € de marketing (7% da receita) e 800 € de investimento apenas se o 1.º semestre correr bem.

Uma casa, duas marcas: cada cliente de uma é apresentado à outra.
Crescer no B2B: empresas e revendedores dão encomendas maiores e mais previsíveis.
Marketing medido: pouco dinheiro, em canais que se medem, com revisão trimestral.

A faturação da PPtronica feita fora do site não está incluída; se existir, soma-se a este cenário.',
  'https://claude.ai/artifact/NZTkqhpgGE2kXjJpPqneei'
)
on conflict (ano) do nothing;

insert into public.prod_plano_itens (ano, seccao, marca, nome, detalhe, meta, meta_texto, atual, t1, t2, t3, t4, trimestre, nivel, estado, ordem)
select 2027, v.seccao, v.marca, v.nome, v.detalhe, v.meta, v.meta_texto, v.atual, v.t1, v.t2, v.t3, v.t4, v.trimestre, v.nivel, v.estado, v.ordem
from (values
  -- Receita prevista por trimestre (€)
  ('receita', 'pp3d', 'Encomendas personalizadas e loja online', null, null::numeric, null, null::numeric, 400::numeric, 700::numeric, 700::numeric, 2000::numeric, null::integer, null, null, 1),
  ('receita', 'pp3d', 'Empresas e revendedores', null, null, null, null, 150, 300, 500, 850, null, null, null, 2),
  ('receita', 'pp3d', 'Área Makers (planos e downloads)', null, null, null, null, 50, 100, 100, 150, null, null, null, 3),
  ('receita', 'pptronica', 'Reparações (≈ 100, a 50 € de média)', null, null, null, null, 900, 1150, 1300, 1650, null, null, null, 4),
  ('receita', 'pptronica', 'Instalação, manutenção e formação', null, null, null, null, 180, 200, 250, 270, null, null, null, 5),
  ('receita', 'pptronica', 'Venda de material eletrónico', null, null, null, null, 120, 150, 150, 180, null, null, null, 6),
  -- Custos de funcionamento (€/ano)
  ('custo', 'ambas', 'Materiais e peças', '25% da receita PP3D, 30% da receita PPtronica', 3450, null, null, null, null, null, null, null, null, null, 1),
  ('custo', 'ambas', 'Contabilidade e seguros', '100 € por mês, a confirmar', 1200, null, null, null, null, null, null, null, null, null, 2),
  ('custo', 'ambas', 'Energia', '50 € por mês', 600, null, null, null, null, null, null, null, null, null, 3),
  ('custo', 'ambas', 'Software, alojamento e comissões de pagamento', '50 € por mês', 600, null, null, null, null, null, null, null, null, null, 4),
  ('custo', 'ambas', 'Portes e deslocações', 'Envios da loja e visitas PPtronica', 400, null, null, null, null, null, null, null, null, null, 5),
  -- Marketing (€/ano)
  ('marketing', 'pp3d', 'Meta Ads (Instagram e Facebook)', '30 € por mês; metade no T4', 360, null, null, null, null, null, null, null, null, null, 1),
  ('marketing', 'pptronica', 'Google Ads local', '20 € por mês', 240, null, null, null, null, null, null, null, null, null, 2),
  ('marketing', 'ambas', 'Kits de amostras e flyers', null, 150, null, null, null, null, null, null, null, null, null, 3),
  ('marketing', 'pp3d', 'Uma feira ou evento maker', null, 100, null, null, null, null, null, null, null, null, null, 4),
  ('marketing', 'ambas', 'Cupões e ofertas de newsletter', null, 50, null, null, null, null, null, null, null, null, null, 5),
  -- Investimento
  ('investimento', 'pp3d', 'Impressora multicor', 'Só se o 1.º semestre faturar ≥ 4 000 € (91% dos 4 400 € previstos)', 800, null, null, null, null, null, null, 3, null, 'por_fazer', 1),
  -- Objetivos
  ('objetivo', 'pp3d', 'Receita total', null, 6000, '6 000 €', 0, null, null, null, null, null, null, null, 1),
  ('objetivo', 'pp3d', 'Parceiros revendedores ativos', null, 4, 'de 1 para 4', 1, null, null, null, null, null, null, null, 2),
  ('objetivo', 'pp3d', 'Clientes empresariais com encomenda', null, 6, '6 empresas', 0, null, null, null, null, null, null, null, 3),
  ('objetivo', 'pp3d', 'Subscritores pagos da área Makers', null, 10, 'de 0 para 10', 0, null, null, null, null, null, null, null, 4),
  ('objetivo', 'pp3d', 'Novos seguidores no Instagram', null, 500, '+500', 0, null, null, null, null, null, null, null, 5),
  ('objetivo', 'pptronica', 'Receita total', null, 6500, '6 500 €', 0, null, null, null, null, null, null, null, 6),
  ('objetivo', 'pptronica', 'Reparações concluídas', null, 100, '100 (≈ 8 por mês)', 0, null, null, null, null, null, null, null, 7),
  ('objetivo', 'pptronica', 'Taxa de aceitação de orçamentos (%)', null, 70, '≥ 70%', null, null, null, null, null, null, null, null, 8),
  ('objetivo', 'pptronica', 'Avaliações no Google', null, 30, '30, média ≥ 4,7', 0, null, null, null, null, null, null, null, 9),
  ('objetivo', 'pptronica', 'Contratos de manutenção com empresas', null, 3, '3', 0, null, null, null, null, null, null, null, 10),
  ('objetivo', 'ambas', 'Clientes que compram nas duas marcas (%)', null, 10, '10% dos clientes', null, null, null, null, null, null, null, null, 11),
  -- KPIs mensais
  ('kpi', 'pp3d', 'Receita', 'Admin › Carteira', null, '500 € em média (200 € no T1, 1 000 € no T4)', null, null, null, null, null, null, null, null, 1),
  ('kpi', 'pptronica', 'Receita', 'Admin › Carteira', null, '540 € em média', null, null, null, null, null, null, null, null, 2),
  ('kpi', 'pptronica', 'Pedidos de orçamento recebidos', 'Admin › Pedidos', null, '12', null, null, null, null, null, null, null, null, 3),
  ('kpi', 'pptronica', 'Taxa de aceitação de orçamentos', 'Admin › Pedidos + inquéritos', null, '≥ 70%', null, null, null, null, null, null, null, null, 4),
  ('kpi', 'pp3d', 'Taxa de conversão da loja online', 'Analytics do site', null, '≥ 1,5%', null, null, null, null, null, null, null, null, 5),
  ('kpi', 'ambas', 'Custo por venda em anúncios', 'Admin › Marketing › Analytics', null, '≤ 5 € (PP3D), ≤ 15 € (PPtronica)', null, null, null, null, null, null, null, null, 6),
  ('kpi', 'pp3d', 'Alcance no Instagram/Facebook', 'Admin › Marketing', null, '2 000 contas (dez. 2026: 27 a 159 por publicação)', null, null, null, null, null, null, null, null, 7),
  ('kpi', 'pp3d', 'Taxa de abertura da newsletter', 'Admin › Newsletter', null, '≥ 35%', null, null, null, null, null, null, null, null, 8),
  ('kpi', 'pptronica', 'Novas avaliações Google', 'Perfil da Empresa Google', null, '3', null, null, null, null, null, null, null, null, 9),
  ('kpi', 'ambas', 'Margem bruta', 'Admin › Carteira', null, '≥ 70%', null, null, null, null, null, null, null, null, 10),
  -- Campanhas de marketing
  ('campanha', 'pp3d', 'Dia dos Namorados — presentes personalizados', 'Instagram, Meta Ads, newsletter', null, null, null, null, null, null, null, 1, null, 'por_fazer', 1),
  ('campanha', 'pptronica', 'Check-up de início de ano para empresas', 'Email, LinkedIn', null, null, null, null, null, null, null, 1, null, 'por_fazer', 2),
  ('campanha', 'pp3d', 'Dia da Mãe e Dia do Pai', 'Instagram, Meta Ads', null, null, null, null, null, null, null, 2, null, 'por_fazer', 3),
  ('campanha', 'pptronica', 'Semana da Reparação — desconto em limpeza de portáteis', 'Google Ads, Perfil Google', null, null, null, null, null, null, null, 2, null, 'por_fazer', 4),
  ('campanha', 'pptronica', 'Regresso às aulas — formatação e preparação de computadores', 'Google Ads, flyers na zona', null, null, null, null, null, null, null, 3, null, 'por_fazer', 5),
  ('campanha', 'pp3d', 'Brindes de fim de ano — pré-venda a empresas', 'Email direto, LinkedIn, amostras', null, null, null, null, null, null, null, 3, null, 'por_fazer', 6),
  ('campanha', 'pp3d', 'Black Friday e Natal — loja e personalizadores', 'Instagram, Meta Ads, newsletter', null, null, null, null, null, null, null, 4, null, 'por_fazer', 7),
  ('campanha', 'ambas', 'Oferta PPtronica + PP3D: reparação com peça impressa incluída', 'Site, WhatsApp, clientes existentes', null, null, null, null, null, null, null, 4, null, 'por_fazer', 8),
  -- Riscos
  ('risco', 'ambas', 'Falta de tempo da equipa no pico do T4', 'Produzir stock dos artigos mais vendidos em setembro–outubro; prazos de encomenda claros no site', null, null, null, null, null, null, null, null, 'alto', null, 1),
  ('risco', 'pp3d', 'Vendas da PP3D abaixo do previsto', 'Rever canais no fim de cada trimestre; reforçar B2B, que tem encomendas maiores', null, null, null, null, null, null, null, null, 'medio', null, 2),
  ('risco', 'ambas', 'Aumento do custo dos anúncios Meta', 'Limite de 5 € por venda (PP3D) e 15 € por reparação (PPtronica); apostar em conteúdo orgânico, newsletter e Google local', null, null, null, null, null, null, null, null, 'medio', null, 3),
  ('risco', 'pp3d', 'Avaria de impressoras', 'Manutenção mensal; impressora nova só no T3 se o 1.º semestre correr bem; peças de substituição em stock (a PPtronica repara)', null, null, null, null, null, null, null, null, 'medio', null, 4),
  ('risco', 'pp3d', 'Concorrência por preço (marketplaces)', 'Competir em personalização, rapidez e produção nacional, não em preço', null, null, null, null, null, null, null, null, 'medio', null, 5),
  ('risco', 'ambas', 'Tesouraria apertada antes do Natal', 'Reservar 500 € no T3 para materiais; pré-venda de brindes a empresas com sinal de 30%', null, null, null, null, null, null, null, null, 'medio', null, 6),
  ('risco', 'pp3d', 'Direitos de autor em modelos 3D', 'Vender só modelos próprios ou com licença comercial, como já é regra', null, null, null, null, null, null, null, null, 'baixo', null, 7),
  -- Próximos passos
  ('tarefa', 'pptronica', 'Juntar a faturação da PPtronica feita fora do site em 2026 e, se existir, somá-la a este cenário', null, null, null, null, null, null, null, null, null, null, 'por_fazer', 1),
  ('tarefa', 'ambas', 'Confirmar a percentagem real de materiais sobre a receita em cada marca', null, null, null, null, null, null, null, null, null, null, 'por_fazer', 2),
  ('tarefa', 'ambas', 'Confirmar custos fixos: renda/espaço, energia, contabilidade, seguros, software', null, null, null, null, null, null, null, null, null, null, 'por_fazer', 3),
  ('tarefa', 'ambas', 'Decidir a remuneração dos sócios', null, null, null, null, null, null, null, null, null, null, 'por_fazer', 4),
  ('tarefa', 'pp3d', 'Escolher a impressora multicor (até 800 €) para uma eventual compra no T3', null, null, null, null, null, null, null, null, null, null, 'por_fazer', 5),
  ('tarefa', 'pp3d', 'Ligar a conta de anúncios Meta com método de pagamento e definir o limite de 30 €/mês', null, null, null, null, null, null, null, null, null, null, 'por_fazer', 6),
  ('tarefa', 'pptronica', 'Criar ou rever o Perfil da Empresa Google da PPtronica', null, null, null, null, null, null, null, null, null, null, 'por_fazer', 7),
  ('tarefa', 'pp3d', 'Preparar o kit de amostras e a lista das 20 empresas a contactar até fevereiro', null, null, null, null, null, null, null, null, null, null, 'por_fazer', 8),
  ('tarefa', 'ambas', 'Marcar as quatro revisões trimestrais do plano (início de abril, julho, outubro e janeiro de 2028)', null, null, null, null, null, null, null, null, null, null, 'por_fazer', 9)
) as v(seccao, marca, nome, detalhe, meta, meta_texto, atual, t1, t2, t3, t4, trimestre, nivel, estado, ordem)
where not exists (select 1 from public.prod_plano_itens where ano = 2027);
