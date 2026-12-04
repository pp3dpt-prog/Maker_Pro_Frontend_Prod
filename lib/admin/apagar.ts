'use client';
// Apagar registos de teste / feitos por engano (admin). Pede sempre confirmação.
import { supabase } from '@/lib/supabaseClient';
import { confirmar, avisar } from '@/lib/admin/dialogo';

/** Encomenda da loja ou de parceiro (itens, pagamentos, movimentos e carteira). Devolve true se apagou. */
export async function apagarEncomendaLoja(enc: { id: string; numero: number; revendedor_id?: string | null }): Promise<boolean> {
  const tipo = enc.revendedor_id ? 'de parceiro ' : '';
  if (!await confirmar(`Apagar a encomenda ${tipo}#${enc.numero}?\n\nApaga os itens, pagamentos registados, movimentos de stock e a linha na carteira. Não dá para desfazer.`)) return false;
  const repor = await confirmar('Repor o stock dos produtos desta encomenda?\n\n"Repor stock" = encomenda de teste ou engano\n"Não mexer" = o stock fica como está', { ok: 'Repor stock', cancelar: 'Não mexer' });
  const { data: faturaPath, error } = await supabase.rpc('apagar_encomenda_loja', { p_id: enc.id, p_repor_stock: repor });
  if (error) { void avisar('Erro: ' + error.message); return false; }
  if (faturaPath) {
    await fetch('/api/admin/revendedores/encomendas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'apagar_ficheiro_fatura', path: faturaPath }),
    }).catch(() => {});
  }
  return true;
}

/** Encomenda a fornecedor (se já recebida, retira primeiro o stock e as despesas). */
export async function apagarEncomendaFornecedor(enc: { id: string; fornecedor: string; estado: string }): Promise<boolean> {
  const extra = enc.estado === 'recebida' ? '\n\nJá foi recebida: o stock e as despesas que criou também são retirados.' : '';
  if (!await confirmar(`Apagar a encomenda a ${enc.fornecedor}?${extra}\n\nNão dá para desfazer.`)) return false;
  const { error } = await supabase.rpc('apagar_encomenda_fornecedor', { p_id: enc.id });
  if (error) { void avisar('Erro: ' + error.message); return false; }
  return true;
}
