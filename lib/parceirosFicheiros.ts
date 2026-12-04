// Ficheiros partilhados entre a pp3d e os Parceiros/Revendedores.
// Bucket privado + tabela prod_parceiros_ficheiros (ver scripts/sql/parceiros_ficheiros.sql).
import { createClient as createAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export const BUCKET_PARCEIROS = 'parceiros_ficheiros';
export const MAX_BYTES_PARCEIROS = 50 * 1024 * 1024; // limite por ficheiro do Supabase Storage (plano gratuito)

// Extensões aceites (o tipo MIME do browser nem sempre existe para STL/3MF)
export const EXTENSOES_PARCEIROS = [
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'heic',
  'pdf', 'txt', 'csv', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods',
  'stl', '3mf', 'obj', 'step', 'stp', 'scad', 'dxf', 'ai', 'eps',
  'zip', 'rar', '7z', 'mp4', 'mov',
];

export type ContextoParceiro =
  | { ok: true; userId: string; isAdmin: boolean; isParceiro: boolean; admin: ReturnType<typeof adminClient> }
  | { ok: false; status: number; error: string };

function adminClient() {
  return createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

/** Utilizador autenticado que seja admin ou parceiro/revendedor. */
export async function contextoParceiro(): Promise<ContextoParceiro> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401, error: 'Não autenticado.' };

  const admin = adminClient();
  const { data: perfil } = await admin.from('prod_perfis').select('role, tipo_utilizador').eq('id', user.id).maybeSingle();
  const adminEmail = process.env.ADMIN_EMAIL;
  const isAdmin = perfil?.role === 'admin'
    || (!!adminEmail && user.email?.toLowerCase().trim() === adminEmail.toLowerCase().trim());
  const isParceiro = perfil?.tipo_utilizador === 'revendedor';
  if (!isAdmin && !isParceiro) return { ok: false, status: 403, error: 'Só disponível para contas de parceiro.' };
  return { ok: true, userId: user.id, isAdmin, isParceiro, admin };
}

export function extensaoDe(nome: string) {
  const i = nome.lastIndexOf('.');
  return i >= 0 ? nome.slice(i + 1).toLowerCase() : '';
}

/** Nome seguro para o caminho no Storage (sem acentos nem espaços). */
export function nomeSeguro(nome: string) {
  return nome.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/_+/g, '_').slice(-120) || 'ficheiro';
}
