// Configuração partilhada dos inquéritos (sem dependências de servidor — pode ser usada no browser).
export type Marca = 'pp3d' | 'pptronica';
export type Situacao = 'recusou' | 'sem_resposta' | 'questao';

export const NOME_MARCA: Record<Marca, string> = { pp3d: 'PP3D', pptronica: 'PPtronica' };

/** Motivos possíveis (o cliente pode escolher vários). A ordem é a que aparece no formulário. */
export const MOTIVOS: Record<Marca, { id: string; label: string }[]> = {
  // PPtronica: inquérito generalista (quem perguntou algo e não voltou), sem perguntas de preço.
  pptronica: [
    { id: 'demora_resposta', label: 'Demoraram a responder-me' },
    { id: 'resposta_pouco_clara', label: 'A resposta não foi clara ou não respondeu ao que perguntei' },
    { id: 'preco', label: 'O valor indicado foi acima do que esperava' },
    { id: 'rapidez', label: 'Precisava de uma solução mais rápida' },
    { id: 'envio', label: 'Levar ou enviar o aparelho era complicado' },
    { id: 'outra_solucao', label: 'Encontrei outra solução' },
    { id: 'so_informacao', label: 'Só queria uma informação' },
    { id: 'a_decidir', label: 'Ainda estou a decidir' },
    { id: 'outro', label: 'Outro motivo' },
  ],
  pp3d: [
    { id: 'preco', label: 'O preço ficou acima do que esperava' },
    { id: 'prazo', label: 'O prazo de entrega era demasiado longo' },
    { id: 'outra_empresa', label: 'Encontrei noutro sítio ou escolhi outra empresa' },
    { id: 'design', label: 'A peça/personalização não era bem o que queria' },
    { id: 'nao_percebi', label: 'Não percebi bem o orçamento ou o que incluía' },
    { id: 'demora_resposta', label: 'Demoraram a responder-me' },
    { id: 'portes', label: 'Os portes ou a entrega não me convinham' },
    { id: 'so_informacao', label: 'Só queria ter uma ideia / informação' },
    { id: 'ja_nao_preciso', label: 'Já não preciso' },
    { id: 'confianca', label: 'Não me senti seguro(a) para avançar' },
    { id: 'outro', label: 'Outro motivo' },
  ],
};

export const SITUACAO_LABEL: Record<Situacao, string> = {
  recusou: 'Recusou o orçamento',
  sem_resposta: 'Não respondeu ao orçamento',
  questao: 'Fez perguntas e não voltou',
};


/** "Como nos conheceu?" — escolha única; 'outro' abre um campo de texto. */
export const COMO_CONHECEU: { id: string; label: string }[] = [
  { id: 'google', label: 'Pesquisa no Google / Google Maps' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'recomendacao', label: 'Recomendação de um amigo ou familiar' },
  { id: 'loja_parceira', label: 'Numa loja parceira' },
  { id: 'ja_cliente', label: 'Já era cliente' },
  { id: 'outro', label: 'Outro' },
];
export const labelComoConheceu = (id?: string | null, outro?: string | null) =>
  !id ? null : id === 'outro' ? (outro ? `Outro: ${outro}` : 'Outro') : COMO_CONHECEU.find(c => c.id === id)?.label ?? id;

/** PPtronica — "O que procurava quando falou connosco?" (escolha única). */
export const PROCURAVA: { id: string; label: string }[] = [
  { id: 'computador', label: 'Reparação de computador ou portátil' },
  { id: 'eletronica', label: 'Reparação de outro aparelho eletrónico' },
  { id: 'impressora3d', label: 'Reparação ou manutenção de impressora 3D' },
  { id: 'instalacao', label: 'Instalação ou configuração de equipamento' },
  { id: 'material', label: 'Comprar material eletrónico' },
  { id: 'informacao', label: 'Só uma informação' },
  { id: 'outro', label: 'Outro' },
];

/** PPtronica — "Conseguiu resolver?" (escolha única). */
export const RESOLVEU: { id: string; label: string }[] = [
  { id: 'outra_empresa', label: 'Sim, com outra empresa' },
  { id: 'sozinho', label: 'Sim, sozinho(a)' },
  { id: 'ainda_nao', label: 'Ainda não' },
  { id: 'ja_nao_preciso', label: 'Já não preciso' },
];

export const labelDe = (lista: { id: string; label: string }[], id?: string | null) => (id ? lista.find(x => x.id === id)?.label ?? id : null);
