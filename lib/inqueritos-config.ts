// Configuração partilhada dos inquéritos (sem dependências de servidor — pode ser usada no browser).
export type Marca = 'pp3d' | 'pptronica';
export type Situacao = 'recusou' | 'sem_resposta' | 'questao';

export const NOME_MARCA: Record<Marca, string> = { pp3d: 'PP3D', pptronica: 'PPtronica' };

/** Motivos possíveis (o cliente pode escolher vários). A ordem é a que aparece no formulário. */
export const MOTIVOS: Record<Marca, { id: string; label: string }[]> = {
  pptronica: [
    { id: 'preco', label: 'O preço ficou acima do que esperava' },
    { id: 'comprei_novo', label: 'Decidi comprar um equipamento novo' },
    { id: 'prazo', label: 'O prazo de reparação era demasiado longo' },
    { id: 'outra_empresa', label: 'Escolhi outra empresa ou outra solução' },
    { id: 'resolvi', label: 'Resolvi sozinho(a) / já não preciso' },
    { id: 'nao_percebi', label: 'Não percebi bem o orçamento ou o que incluía' },
    { id: 'demora_resposta', label: 'Demoraram a responder-me' },
    { id: 'envio', label: 'Enviar ou levar o equipamento era complicado' },
    { id: 'so_informacao', label: 'Só queria ter uma ideia / informação' },
    { id: 'confianca', label: 'Não me senti seguro(a) para avançar' },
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
