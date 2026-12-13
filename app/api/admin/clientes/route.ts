// Procurar clientes para associar a um pedido/reparação (admin):
//  - contas registadas no pp3d.pt (prod_perfis) por nome, email ou NIF
//  - contactos de pedidos anteriores (clientes sem conta: balcão, telefone…)
import { NextRequest, NextResponse } from 'next/server';
import { exigirAdmin } from '@/lib/admin/servidor';

export async function GET(req: NextRequest) {
  const r = await exigirAdmin();
  if (r.erro) return r.erro;
  const { admin } = r;
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().replace(/[%,()]/g, ' ').slice(0, 80);
  if (q.length < 2) return NextResponse.json({ contas: [], contactos: [] });
  const like = `%${q}%`;

  const { data: perfis } = await admin.from('prod_perfis')
    .select('id, email, nome_completo, nif, role, tipo_utilizador')
    .or(`email.ilike.${like},nome_completo.ilike.${like},nif.ilike.${like}`)
    .limit(15);

  const { data: peds } = await admin.from('prod_pedidos_orcamento')
    .select('user_id, contacto_nome, contacto_email, contacto_telefone, empresa, morada_envio, created_at')
    .or(`contacto_nome.ilike.${like},contacto_email.ilike.${like},contacto_telefone.ilike.${like},empresa.ilike.${like}`)
    .order('created_at', { ascending: false })
    .limit(60);

  // Contactos únicos (por email, ou nome+telefone quando não há email)
  const vistos = new Set<string>();
  const contactos = [];
  for (const p of peds ?? []) {
    const chave = (p.contacto_email || `${p.contacto_nome}|${p.contacto_telefone}`).toLowerCase();
    if (!p.contacto_nome || vistos.has(chave)) continue;
    vistos.add(chave);
    contactos.push({ nome: p.contacto_nome, email: p.contacto_email || '', telefone: p.contacto_telefone || '', empresa: p.empresa || '', morada: p.morada_envio || '' });
    if (contactos.length >= 10) break;
  }

  const contas = (perfis ?? []).filter(p => p.role !== 'admin').map(p => ({
    id: p.id, email: p.email ?? '', nome: p.nome_completo ?? '', nif: p.nif ?? '', tipo: p.tipo_utilizador ?? '',
  }));
  return NextResponse.json({ contas, contactos });
}
