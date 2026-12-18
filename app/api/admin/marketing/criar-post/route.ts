// Cria um post de marketing (rascunho ou agendado). Não publica nada — só grava.
// Publicar é sempre uma ação separada (publicar-agora, ou o cron de agendados).
import { createClient as createAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import { ehPerfilMarca, nomePerfil, PERFIL_PRINCIPAL } from '@/lib/perfis-marca';
import { perfilConfigurado } from '@/lib/meta';

async function assertAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, status: 401, error: 'Não autenticado.' };

  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail && user.email?.toLowerCase().trim() === adminEmail.toLowerCase().trim()) {
    return { ok: true as const, userId: user.id };
  }
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: perfil } = await admin.from('prod_perfis').select('role').eq('id', user.id).maybeSingle();
  if (perfil?.role === 'admin') return { ok: true as const, userId: user.id };
  return { ok: false as const, status: 403, error: 'Sem permissão.' };
}

export async function POST(request: Request) {
  const guard = await assertAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const { produto_id, legenda, imagens, canal, agendado_para, video_url, abordagem, perfis, legendas_perfis } = await request.json();

  // Perfis de marca onde publicar (PP3D, PPtronica…). Sem nada, fica só na PP3D, como antes.
  const pedidos = Array.isArray(perfis) ? [...new Set(perfis.filter(ehPerfilMarca))] : [PERFIL_PRINCIPAL];
  // Perfis extra sem credenciais da Meta configuradas (ex.: PPtronica antes de pôr as env vars
  // na Vercel) ficam de fora, para o post não falhar por causa deles.
  const ignorados = pedidos.filter(p => p !== PERFIL_PRINCIPAL && !perfilConfigurado(p));
  const perfisOk: string[] = pedidos.filter(p => !ignorados.includes(p));
  if (perfisOk.length === 0) {
    return NextResponse.json({
      error: ignorados.length
        ? `O perfil ${ignorados.map(nomePerfil).join(', ')} ainda não está ligado à Meta (faltam as variáveis na Vercel).`
        : 'Escolhe pelo menos um perfil.',
    }, { status: 400 });
  }
  const legendasOk: Record<string, string> = {};
  if (legendas_perfis && typeof legendas_perfis === 'object') {
    for (const [k, v] of Object.entries(legendas_perfis)) {
      if (ehPerfilMarca(k) && perfisOk.includes(k) && typeof v === 'string' && v.trim()) legendasOk[k] = v.trim();
    }
  }
  const soPrincipal = perfisOk.length === 1 && perfisOk[0] === PERFIL_PRINCIPAL && Object.keys(legendasOk).length === 0;

  // Num Reel (video_url), imagens[0] é a imagem de partida — serve de miniatura no admin.
  if (!legenda || !Array.isArray(imagens) || imagens.length === 0 || !canal) {
    return NextResponse.json({ error: 'legenda, imagens e canal são obrigatórios.' }, { status: 400 });
  }
  if (video_url && !String(video_url).startsWith('https://')) {
    return NextResponse.json({ error: 'video_url inválido.' }, { status: 400 });
  }
  if (!['instagram', 'facebook', 'ambos'].includes(canal)) {
    return NextResponse.json({ error: 'canal inválido.' }, { status: 400 });
  }

  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data, error } = await admin
    .from('prod_marketing_posts')
    .insert([{
      produto_id: produto_id ?? null,
      legenda,
      imagens,
      canal,
      estado: agendado_para ? 'agendado' : 'rascunho',
      agendado_para: agendado_para ?? null,
      criado_por: guard.userId,
      // Só se envia quando é Reel, para os posts de imagem continuarem a gravar mesmo antes
      // de correr scripts/sql/marketing_reels.sql.
      ...(video_url ? { video_url, abordagem: abordagem ?? null } : {}),
      // Só se envia com mais perfis, para continuar a gravar antes de correr scripts/sql/marketing_perfis.sql.
      ...(soPrincipal ? {} : { perfis: perfisOk, legendas_perfis: legendasOk }),
    }])
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const aviso = ignorados.length
    ? `Não sai em ${ignorados.map(nomePerfil).join(', ')}: perfil ainda não ligado à Meta (faltam as variáveis na Vercel).`
    : undefined;
  return NextResponse.json({ ok: true, post: data, ...(aviso ? { aviso } : {}) });
}
