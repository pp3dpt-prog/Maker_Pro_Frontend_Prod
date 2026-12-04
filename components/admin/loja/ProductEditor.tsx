'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabaseClient';
import { s, slugify, prazoEntrega, PRAZO_DEFAULT, type PrazoConfig } from '@/app/admin/loja/_ui';

interface Categoria { id: string; nome: string; }
interface DesignOpt { id: string; nome: string; }

interface Variante {
  id?: string;          // presente = já existe na DB
  cor: string;          // cor base
  cor_secundaria: string; // só se duasCores
  cor_terciaria: string;  // só se tresCores
  tamanho: string;
  sku: string;
  stock: number;
  preco_cents: number | null;  // override (null = herda)
  ativo: boolean;
  cor_hex: string;      // amostra de cor (usada nos filamentos)
}

interface Marca { id: string; nome: string; }
const MATERIAIS = ['PLA', 'PLA+', 'PLA Silk', 'PLA Matte', 'PETG', 'TPU', 'ABS', 'ASA', 'Nylon', 'PC'];

interface Imagem {
  id?: string;
  url: string;
  ordem: number;
}

const ESTADOS = ['rascunho', 'ativo', 'parceiro', 'inativo'];
const ESTADO_LABEL: Record<string, string> = { rascunho: 'rascunho', ativo: 'ativo', parceiro: 'só parceiros (fora da loja)', inativo: 'inativo' };

// euros (string) <-> cents
const toCents = (v: string): number | null => {
  if (v.trim() === '') return null;
  const n = parseFloat(v.replace(',', '.'));
  return isNaN(n) ? null : Math.round(n * 100);
};
const toEuros = (c: number | null | undefined): string => (c == null ? '' : (c / 100).toString());

export default function ProductEditor({ produtoId }: { produtoId?: string }) {
  const router = useRouter();
  const isEdit = !!produtoId;

  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [designs, setDesigns] = useState<DesignOpt[]>([]);

  const [nome, setNome] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [descricao, setDescricao] = useState('');
  const [tags, setTags] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [preco, setPreco] = useState('');
  const [precoPromo, setPrecoPromo] = useState('');
  const [estado, setEstado] = useState('rascunho');
  const [designId, setDesignId] = useState('');
  const [permitePersonalizar, setPermitePersonalizar] = useState(false);
  const [duasCores, setDuasCores] = useState(false);
  const [tresCores, setTresCores] = useState(false);
  const [sobEncomenda, setSobEncomenda] = useState(false);
  const [requerOrcamento, setRequerOrcamento] = useState(false);
  const [prazoCfg, setPrazoCfg] = useState<PrazoConfig>(PRAZO_DEFAULT);
  const [portes, setPortes] = useState('');
  const [pesoGramas, setPesoGramas] = useState('');
  const [stockSimples, setStockSimples] = useState('0'); // usado se sem variantes

  // Parceiros/Revendedores
  const [codigoCatalogo, setCodigoCatalogo] = useState('');
  const [precoParceiro, setPrecoParceiro] = useState('');
  const [paraParceiros, setParaParceiros] = useState(false);
  const [exclusivoDe, setExclusivoDe] = useState('');
  const [textosPorUnidade, setTextosPorUnidade] = useState(false);
  const [textoLabel, setTextoLabel] = useState('Nome');
  const [textoMax, setTextoMax] = useState('');
  const [revendedores, setRevendedores] = useState<{ user_id: string; email: string; condicoes: { nome_loja: string | null } | null }[]>([]);
  useEffect(() => {
    fetch('/api/admin/revendedores').then(r => r.ok ? r.json() : null).then(j => j && setRevendedores(j.revendedores)).catch(() => {});
  }, []);

  // Filamento (revenda, só visível a makers)
  const [tipo, setTipo] = useState<'peca' | 'filamento'>('peca');
  const [marcas, setMarcas] = useState<Marca[]>([]);
  const [filMarcaId, setFilMarcaId] = useState('');
  const [filMaterial, setFilMaterial] = useState('PLA');
  const [filDiametro, setFilDiametro] = useState('1.75');
  const [filPeso, setFilPeso] = useState('1000');
  const [filBicoMin, setFilBicoMin] = useState('');
  const [filBicoMax, setFilBicoMax] = useState('');
  const [filMesaMin, setFilMesaMin] = useState('');
  const [filMesaMax, setFilMesaMax] = useState('');
  const [filFicha, setFilFicha] = useState('');
  const [filNotas, setFilNotas] = useState('');

  const [variantes, setVariantes] = useState<Variante[]>([]);
  const [imagens, setImagens] = useState<Imagem[]>([]);
  const [removedVarIds, setRemovedVarIds] = useState<string[]>([]);
  const [removedImgIds, setRemovedImgIds] = useState<string[]>([]);

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [erro, setErro] = useState('');

  // Auto-slug enquanto não for editado à mão
  useEffect(() => { if (!slugTouched) setSlug(slugify(nome)); }, [nome, slugTouched]);

  // Carregar opções (categorias + designs)
  useEffect(() => {
    (async () => {
      const [{ data: cats }, { data: dsgs }, { data: cfg }, { data: mrc }] = await Promise.all([
        supabase.from('prod_loja_categorias').select('id, nome').order('ordem'),
        supabase.from('prod_designs').select('id, nome').order('nome'),
        supabase.from('prod_loja_config').select('prazo_stock_min, prazo_stock_max, prazo_producao_min, prazo_producao_max').eq('id', 1).maybeSingle(),
        supabase.from('prod_loja_marcas').select('id, nome').order('ordem'),
      ]);
      setMarcas((mrc ?? []) as Marca[]);
      setCategorias((cats ?? []) as Categoria[]);
      setDesigns((dsgs ?? []) as DesignOpt[]);
      if (cfg) setPrazoCfg(cfg as PrazoConfig);
    })();
  }, []);

  // Carregar produto existente
  const loadProduto = useCallback(async () => {
    if (!produtoId) return;
    setLoading(true);
    const { data: p, error } = await supabase
      .from('prod_loja_produtos')
      .select('*, prod_loja_variantes(*), prod_loja_imagens(*), prod_loja_filamento_detalhes(*)')
      .eq('id', produtoId)
      .single();
    if (error || !p) { setErro(error?.message ?? 'Produto não encontrado.'); setLoading(false); return; }

    setNome(p.nome ?? ''); setSlug(p.slug ?? ''); setSlugTouched(true);
    setDescricao(p.descricao ?? '');
    setTags(((p.tags ?? []) as string[]).join(', '));
    setCategoriaId(p.categoria_id ?? '');
    setPreco(toEuros(p.preco_cents));
    setPrecoPromo(toEuros(p.preco_promo_cents));
    setEstado(p.estado ?? 'rascunho');
    setDesignId(p.design_id ?? '');
    setPermitePersonalizar(!!p.permite_personalizar);
    setDuasCores(!!p.duas_cores);
    setTresCores(!!p.tres_cores);
    setSobEncomenda(!!p.sob_encomenda);
    setRequerOrcamento(!!p.requer_orcamento);
    setPortes(toEuros(p.portes_cents));
    setPesoGramas(p.peso_gramas != null ? String(p.peso_gramas) : '');
    setStockSimples(String(p.stock ?? 0));
    setCodigoCatalogo(p.codigo ?? '');
    setPrecoParceiro(toEuros(p.preco_parceiro_cents));
    setParaParceiros(!!p.parceiros);
    setExclusivoDe(p.parceiro_exclusivo_id ?? '');
    setTextosPorUnidade(!!p.textos_por_unidade);
    setTextoLabel(p.texto_label ?? 'Nome');
    setTextoMax(p.texto_max != null ? String(p.texto_max) : '');
    setTipo(p.tipo === 'filamento' ? 'filamento' : 'peca');
    const fd = Array.isArray(p.prod_loja_filamento_detalhes) ? p.prod_loja_filamento_detalhes[0] : p.prod_loja_filamento_detalhes;
    if (fd) {
      setFilMarcaId(fd.marca_id ?? '');
      setFilMaterial(fd.material ?? 'PLA');
      setFilDiametro(fd.diametro_mm != null ? String(fd.diametro_mm) : '1.75');
      setFilPeso(fd.peso_liquido_g != null ? String(fd.peso_liquido_g) : '1000');
      setFilBicoMin(fd.temp_bico_min != null ? String(fd.temp_bico_min) : '');
      setFilBicoMax(fd.temp_bico_max != null ? String(fd.temp_bico_max) : '');
      setFilMesaMin(fd.temp_mesa_min != null ? String(fd.temp_mesa_min) : '');
      setFilMesaMax(fd.temp_mesa_max != null ? String(fd.temp_mesa_max) : '');
      setFilFicha(fd.ficha_tecnica_url ?? '');
      setFilNotas(fd.notas ?? '');
    }
    setVariantes(((p.prod_loja_variantes ?? []) as any[]).map(v => ({
      id: v.id, cor: v.cor ?? '', cor_secundaria: v.cor_secundaria ?? '', cor_terciaria: v.cor_terciaria ?? '', tamanho: v.tamanho ?? '', sku: v.sku ?? '',
      stock: v.stock ?? 0, preco_cents: v.preco_cents, ativo: v.ativo ?? true, cor_hex: v.cor_hex ?? '',
    })));
    setImagens(((p.prod_loja_imagens ?? []) as any[]).map(i => ({ id: i.id, url: i.url, ordem: i.ordem ?? 0 })).sort((a, b) => a.ordem - b.ordem));
    setLoading(false);
  }, [produtoId]);

  useEffect(() => { loadProduto(); }, [loadProduto]);

  // Paleta de filamentos (/admin/cores) para sugerir nomes de cor nas variantes
  const [paleta, setPaleta] = useState<{ nome: string; hex: string }[]>([]);
  useEffect(() => {
    supabase.from('prod_cores').select('nome, hex').eq('ativo', true).order('ordem')
      .then(({ data }) => setPaleta((data ?? []) as { nome: string; hex: string }[]));
  }, []);

  // ── Variantes ──
  function addVariante() {
    setVariantes(prev => [...prev, { cor: '', cor_secundaria: '', cor_terciaria: '', tamanho: '', sku: '', stock: 0, preco_cents: null, ativo: true, cor_hex: '' }]);
  }
  function updVariante(i: number, patch: Partial<Variante>) {
    setVariantes(prev => prev.map((v, idx) => idx === i ? { ...v, ...patch } : v));
  }
  function rmVariante(i: number) {
    setVariantes(prev => {
      const v = prev[i];
      if (v.id) setRemovedVarIds(r => [...r, v.id!]);
      return prev.filter((_, idx) => idx !== i);
    });
  }

  // ── Fotos ──
  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true); setErro('');
    for (const file of Array.from(files)) {
      try {
        const base64 = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(r.result as string);
          r.onerror = rej;
          r.readAsDataURL(file);
        });
        const resp = await fetch('/api/admin/loja/upload', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_base64: base64 }),
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error ?? 'Erro no upload');
        setImagens(prev => [...prev, { url: json.url, ordem: prev.length }]);
      } catch (e: any) {
        setErro('Foto: ' + (e.message ?? 'erro'));
      }
    }
    setUploading(false);
  }
  function rmImagem(i: number) {
    setImagens(prev => {
      const img = prev[i];
      if (img.id) setRemovedImgIds(r => [...r, img.id!]);
      return prev.filter((_, idx) => idx !== i).map((x, idx) => ({ ...x, ordem: idx }));
    });
  }
  function moveImagem(i: number, dir: -1 | 1) {
    setImagens(prev => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next.map((x, idx) => ({ ...x, ordem: idx }));
    });
  }

  // ── Guardar ──
  async function guardar() {
    if (!nome.trim()) { setErro('O nome é obrigatório.'); return; }
    if (!requerOrcamento && toCents(preco) == null) { setErro('Preço inválido (ou marca "requer orçamento").'); return; }
    if (tipo === 'filamento' && !filMaterial.trim()) { setErro('Indica o material do filamento.'); return; }
    setSaving(true); setErro('');

    const payload = {
      nome: nome.trim(),
      slug: slug.trim() || slugify(nome),
      descricao: descricao.trim() || null,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
      categoria_id: categoriaId || null,
      preco_cents: toCents(preco) ?? 0,
      preco_promo_cents: toCents(precoPromo),
      // Um produto exclusivo de um parceiro nunca aparece na loja pública
      estado: exclusivoDe && estado === 'ativo' ? 'parceiro' : estado,
      design_id: designId || null,
      permite_personalizar: permitePersonalizar,
      duas_cores: duasCores,
      tres_cores: duasCores && tresCores,
      sob_encomenda: sobEncomenda,
      requer_orcamento: requerOrcamento,
      portes_cents: toCents(portes),
      peso_gramas: pesoGramas.trim() === '' ? null : parseInt(pesoGramas, 10),
      stock: variantes.length > 0 ? 0 : (parseInt(stockSimples, 10) || 0),
      tipo,
      codigo: codigoCatalogo.trim().toUpperCase() || null,
      preco_parceiro_cents: toCents(precoParceiro),
      parceiros: paraParceiros,
      parceiro_exclusivo_id: exclusivoDe || null,
      textos_por_unidade: textosPorUnidade,
      texto_label: textoLabel.trim() || 'Nome',
      texto_max: textoMax.trim() === '' ? null : Math.max(1, parseInt(textoMax, 10) || 1),
      updated_at: new Date().toISOString(),
    };

    let id = produtoId;
    if (isEdit) {
      const { error } = await supabase.from('prod_loja_produtos').update(payload).eq('id', produtoId);
      if (error) { setErro('Produto: ' + error.message); setSaving(false); return; }
    } else {
      const { data, error } = await supabase.from('prod_loja_produtos').insert(payload).select('id').single();
      if (error || !data) { setErro('Produto: ' + (error?.message ?? '')); setSaving(false); return; }
      id = data.id;
    }

    // Detalhes do filamento (só makers veem)
    const intOuNull = (v: string) => (v.trim() === '' ? null : parseInt(v, 10));
    if (tipo === 'filamento') {
      const { error: fErr } = await supabase.from('prod_loja_filamento_detalhes').upsert({
        produto_id: id,
        marca_id: filMarcaId || null,
        material: filMaterial.trim(),
        diametro_mm: parseFloat(filDiametro.replace(',', '.')) || 1.75,
        peso_liquido_g: parseInt(filPeso, 10) || 1000,
        temp_bico_min: intOuNull(filBicoMin), temp_bico_max: intOuNull(filBicoMax),
        temp_mesa_min: intOuNull(filMesaMin), temp_mesa_max: intOuNull(filMesaMax),
        ficha_tecnica_url: filFicha.trim() || null,
        notas: filNotas.trim() || null,
      });
      if (fErr) { setErro('Filamento: ' + fErr.message); setSaving(false); return; }
    } else if (isEdit) {
      await supabase.from('prod_loja_filamento_detalhes').delete().eq('produto_id', id);
    }

    // Variantes: apagar removidas, update existentes, insert novas
    if (removedVarIds.length) await supabase.from('prod_loja_variantes').delete().in('id', removedVarIds);
    for (let i = 0; i < variantes.length; i++) {
      const v = variantes[i];
      const row = {
        produto_id: id, cor: v.cor || null, cor_secundaria: duasCores ? (v.cor_secundaria || null) : null,
        cor_terciaria: (duasCores && tresCores) ? (v.cor_terciaria || null) : null,
        tamanho: v.tamanho || null, sku: v.sku || null,
        stock: v.stock || 0, preco_cents: v.preco_cents, ordem: i, ativo: v.ativo,
        cor_hex: v.cor_hex || null,
      };
      if (v.id) await supabase.from('prod_loja_variantes').update(row).eq('id', v.id);
      else await supabase.from('prod_loja_variantes').insert(row);
    }

    // Imagens: apagar removidas, update ordem das existentes, insert novas
    if (removedImgIds.length) await supabase.from('prod_loja_imagens').delete().in('id', removedImgIds);
    for (let i = 0; i < imagens.length; i++) {
      const img = imagens[i];
      if (img.id) await supabase.from('prod_loja_imagens').update({ ordem: i }).eq('id', img.id);
      else await supabase.from('prod_loja_imagens').insert({ produto_id: id, url: img.url, ordem: i });
    }

    setSaving(false);
    router.push('/admin/loja');
  }

  if (loading) return <div style={s.page}><div style={s.wrap}><p style={{ color: '#8a96aa' }}>A carregar…</p></div></div>;

  const fieldRow: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 };
  const gridCols = (duasCores && tresCores ? '1fr 1fr 1fr 1fr 1fr 70px 80px'
    : duasCores ? '1fr 1fr 1fr 1fr 70px 80px'
    : '1fr 1fr 1fr 80px 90px') + (tipo === 'filamento' ? ' 56px' : '') + ' 36px';
  const stockAtual = variantes.length > 0 ? variantes.reduce((a, v) => a + (v.stock || 0), 0) : (parseInt(stockSimples, 10) || 0);
  const prazo = prazoEntrega({ stockTotal: stockAtual, sobEncomenda }, prazoCfg);

  return (
    <div style={s.page}>
      <datalist id="pp3d-paleta-cores">{paleta.map(c => <option key={c.hex} value={c.nome} />)}</datalist>
      <div style={s.wrap}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          <h1 style={s.h1}>{isEdit ? 'Editar produto' : 'Novo produto'}</h1>
          <Link href="/admin/loja" style={s.btnGhost}>← Produtos</Link>
        </div>

        {erro && <p style={{ color: '#f87171', marginBottom: 16 }}>{erro}</p>}

        {/* Tipo de produto */}
        <div style={{ ...s.card, marginBottom: 20, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ ...s.label, margin: 0 }}>Tipo</span>
          {(['peca', 'filamento'] as const).map(t => (
            <button key={t} type="button" onClick={() => setTipo(t)} style={{
              ...s.btnGhost,
              background: tipo === t ? '#1d4ed8' : 'transparent', color: tipo === t ? '#fff' : '#94a3b8',
              borderColor: tipo === t ? '#1d4ed8' : '#1e293b',
            }}>{t === 'peca' ? '🧩 Peça 3D (loja pública)' : '🧵 Filamento (só makers)'}</button>
          ))}
          {tipo === 'filamento' && (
            <span style={{ fontSize: 12, color: '#8a96aa' }}>Aparece só em /makers/filamentos — fora da loja pública, do Google e do feed.</span>
          )}
        </div>

        {/* Dados base */}
        <div style={{ ...s.card, marginBottom: 20 }}>
          <div style={fieldRow}>
            <div>
              <label style={s.label}>Nome *</label>
              <input style={s.input} value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex: Marcador de livros" />
            </div>
            <div>
              <label style={s.label}>Slug (URL)</label>
              <input style={s.input} value={slug} onChange={e => { setSlug(e.target.value); setSlugTouched(true); }} placeholder="marcador-de-livros" />
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={s.label}>Descrição</label>
            <textarea style={{ ...s.input, minHeight: 90, resize: 'vertical' }} value={descricao} onChange={e => setDescricao(e.target.value)} />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={s.label}>Tags</label>
            <input style={s.input} value={tags} onChange={e => setTags(e.target.value)} placeholder="pet-tags, natal, promo-agosto (separadas por vírgula)" />
          </div>

          <div style={fieldRow}>
            <div>
              <label style={s.label}>Categoria</label>
              <select style={s.input} value={categoriaId} onChange={e => setCategoriaId(e.target.value)}>
                <option value="">— Sem categoria —</option>
                {categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div>
              <label style={s.label}>Estado</label>
              <select style={s.input} value={estado} onChange={e => setEstado(e.target.value)}>
                {ESTADOS.map(e => <option key={e} value={e}>{ESTADO_LABEL[e]}</option>)}
              </select>
            </div>
          </div>

          <div style={fieldRow}>
            <div>
              <label style={s.label}>Preço (€) *</label>
              <input style={s.input} value={preco} onChange={e => setPreco(e.target.value)} placeholder="19.99" inputMode="decimal" />
            </div>
            <div>
              <label style={s.label}>Preço promo (€)</label>
              <input style={s.input} value={precoPromo} onChange={e => setPrecoPromo(e.target.value)} placeholder="vazio = sem promo" inputMode="decimal" />
            </div>
          </div>

          <div style={fieldRow}>
            <div>
              <label style={s.label}>Portes (€) — override</label>
              <input style={s.input} value={portes} onChange={e => setPortes(e.target.value)} placeholder="vazio = usa portes globais" inputMode="decimal" />
            </div>
            <div>
              <label style={s.label}>Peso (gramas)</label>
              <input style={s.input} value={pesoGramas} onChange={e => setPesoGramas(e.target.value)} placeholder="Ex: 50" inputMode="numeric" />
            </div>
          </div>
        </div>

        {/* Parceiros / Revendedores */}
        <div style={{ ...s.card, marginBottom: 20 }}>
          <label style={{ ...s.label, marginBottom: 12 }}>Parceiros / Revendedores</label>
          <div style={fieldRow}>
            <div>
              <label style={s.label}>Código no catálogo</label>
              <input style={{ ...s.input, textTransform: 'uppercase' }} value={codigoCatalogo} onChange={e => setCodigoCatalogo(e.target.value)} placeholder="Ex.: PP-001 (vazio = usa o slug)" />
            </div>
            <div>
              <label style={s.label}>Exclusivo de um parceiro</label>
              <select style={s.input} value={exclusivoDe} onChange={e => setExclusivoDe(e.target.value)}>
                <option value="">— Não (catálogo geral) —</option>
                {revendedores.map(r => <option key={r.user_id} value={r.user_id}>{r.condicoes?.nome_loja || r.email}</option>)}
              </select>
            </div>
          </div>
          <div style={fieldRow}>
            <div>
              <label style={s.label}>Preço de parceiro (€)</label>
              <input style={s.input} value={precoParceiro} onChange={e => setPrecoParceiro(e.target.value)} inputMode="decimal"
                placeholder="vazio = PVP − desconto % de cada parceiro" />
            </div>
            <div style={{ fontSize: 12, color: '#8a96aa', alignSelf: 'end', paddingBottom: 10 }}>
              {(() => {
                const pvp = toCents(preco); const pp = toCents(precoParceiro);
                if (pp == null || !pvp) return 'Com preço fixo, todos os parceiros pagam este valor (antes de códigos de campanha), em todas as variantes.';
                return `Margem do parceiro ao PVP: ${(((pvp - pp) / pvp) * 100).toFixed(0)}% (${((pvp - pp) / 100).toFixed(2)} € por unidade).`;
              })()}
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#cbd5e1', marginTop: 4 }}>
            <input type="checkbox" checked={paraParceiros || !!exclusivoDe} disabled={!!exclusivoDe} onChange={e => setParaParceiros(e.target.checked)} />
            Disponível no catálogo de parceiros (PVP = preço acima; cada parceiro paga com o seu desconto)
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#cbd5e1', marginTop: 10 }}>
            <input type="checkbox" checked={textosPorUnidade} onChange={e => setTextosPorUnidade(e.target.checked)} />
            O parceiro indica um texto por unidade (ex.: um nome por porta-chaves) — a quantidade é o número de textos
          </label>
          {textosPorUnidade && (
            <div style={{ ...fieldRow, marginTop: 8 }}>
              <div>
                <label style={s.label}>Nome do campo</label>
                <input style={s.input} value={textoLabel} onChange={e => setTextoLabel(e.target.value)} placeholder="Nome" />
              </div>
              <div>
                <label style={s.label}>Máx. caracteres por texto</label>
                <input style={s.input} value={textoMax} onChange={e => setTextoMax(e.target.value)} inputMode="numeric" placeholder="vazio = sem limite" />
              </div>
            </div>
          )}
          <p style={{ fontSize: 12, color: '#8a96aa', margin: '8px 0 0' }}>
            Para um produto que não deve aparecer na loja pública, usa o estado &quot;só parceiros&quot;. Um produto exclusivo só aparece ao parceiro escolhido e nunca na loja pública (o estado &quot;ativo&quot; passa a &quot;só parceiros&quot;).
          </p>
        </div>

        {/* Dados do filamento */}
        {tipo === 'filamento' && (
          <div style={{ ...s.card, marginBottom: 20 }}>
            <label style={{ ...s.label, marginBottom: 12 }}>Dados do filamento</label>
            <div style={fieldRow}>
              <div>
                <label style={s.label}>Marca</label>
                <select style={s.input} value={filMarcaId} onChange={e => setFilMarcaId(e.target.value)}>
                  <option value="">— Escolhe a marca —</option>
                  {marcas.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                </select>
                {marcas.length === 0 && <p style={{ fontSize: 12, color: '#8a96aa', margin: '6px 0 0' }}>Cria as marcas em <Link href="/admin/loja/marcas" style={{ color: '#60a5fa' }}>Marcas</Link>.</p>}
              </div>
              <div>
                <label style={s.label}>Material *</label>
                <input style={s.input} list="pp3d-materiais" value={filMaterial} onChange={e => setFilMaterial(e.target.value)} />
                <datalist id="pp3d-materiais">{MATERIAIS.map(m => <option key={m} value={m} />)}</datalist>
              </div>
            </div>
            <div style={fieldRow}>
              <div>
                <label style={s.label}>Diâmetro (mm)</label>
                <select style={s.input} value={filDiametro} onChange={e => setFilDiametro(e.target.value)}>
                  <option value="1.75">1.75</option>
                  <option value="2.85">2.85</option>
                </select>
              </div>
              <div>
                <label style={s.label}>Peso líquido (g)</label>
                <input style={s.input} value={filPeso} onChange={e => setFilPeso(e.target.value)} inputMode="numeric" placeholder="1000" />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 16, marginBottom: 16 }}>
              <div><label style={s.label}>Bico mín. °C</label><input style={s.input} value={filBicoMin} onChange={e => setFilBicoMin(e.target.value)} inputMode="numeric" placeholder="190" /></div>
              <div><label style={s.label}>Bico máx. °C</label><input style={s.input} value={filBicoMax} onChange={e => setFilBicoMax(e.target.value)} inputMode="numeric" placeholder="220" /></div>
              <div><label style={s.label}>Mesa mín. °C</label><input style={s.input} value={filMesaMin} onChange={e => setFilMesaMin(e.target.value)} inputMode="numeric" placeholder="50" /></div>
              <div><label style={s.label}>Mesa máx. °C</label><input style={s.input} value={filMesaMax} onChange={e => setFilMesaMax(e.target.value)} inputMode="numeric" placeholder="60" /></div>
            </div>
            <div style={fieldRow}>
              <div>
                <label style={s.label}>Ficha técnica (link)</label>
                <input style={s.input} value={filFicha} onChange={e => setFilFicha(e.target.value)} placeholder="https://…" />
              </div>
              <div>
                <label style={s.label}>Dica para o maker (visível)</label>
                <input style={s.input} value={filNotas} onChange={e => setFilNotas(e.target.value)} placeholder="Ex: secar 4h a 55 °C antes de usar" />
              </div>
            </div>
            <p style={{ fontSize: 12, color: '#8a96aa', margin: 0 }}>Cada cor é uma variante (em baixo) — escolhe a cor da amostra na última coluna. Lembra-te de pôr o peso/portes da bobina.</p>
          </div>
        )}

        {/* Ligação ao personalizador */}
        <div style={{ ...s.card, marginBottom: 20 }}>
          <label style={{ ...s.label, marginBottom: 12 }}>Ligação ao personalizador</label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={permitePersonalizar} onChange={e => setPermitePersonalizar(e.target.checked)} />
            <span style={{ fontSize: 14, color: '#cbd5e1' }}>Este produto pode ser personalizado (mostra botão para o customizador)</span>
          </label>
          {permitePersonalizar && (
            <div>
              <label style={s.label}>Design associado</label>
              <select style={s.input} value={designId} onChange={e => setDesignId(e.target.value)}>
                <option value="">— Escolhe um design —</option>
                {designs.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
              </select>
            </div>
          )}
        </div>

        {/* Variantes */}
        <div style={{ ...s.card, marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <label style={{ ...s.label, margin: 0 }}>
              Variantes{tresCores && duasCores ? ' (cor base / cor secundária / cor terciária / tamanho)' : duasCores ? ' (cor base / cor secundária / tamanho)' : ' (cor / tamanho)'}
            </label>
            <button style={s.btnGhost} onClick={addVariante} type="button">+ Adicionar variante</button>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, cursor: 'pointer' }}>
            <input type="checkbox" checked={duasCores} onChange={e => { setDuasCores(e.target.checked); if (!e.target.checked) setTresCores(false); }} />
            <span style={{ fontSize: 14, color: '#cbd5e1' }}>A peça pode ter duas cores (cor base + cor secundária)</span>
          </label>
          {duasCores && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, marginLeft: 26, cursor: 'pointer' }}>
              <input type="checkbox" checked={tresCores} onChange={e => setTresCores(e.target.checked)} />
              <span style={{ fontSize: 14, color: '#cbd5e1' }}>A peça pode ter uma terceira cor (ex.: patamares + letras)</span>
            </label>
          )}

          {variantes.length === 0 ? (
            <div>
              <p style={{ fontSize: 13, color: '#8a96aa', marginBottom: 12 }}>Sem variantes — usa o stock simples do produto:</p>
              <div style={{ maxWidth: 200 }}>
                <label style={s.label}>Stock</label>
                <input style={s.input} value={stockSimples} onChange={e => setStockSimples(e.target.value)} inputMode="numeric" />
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: gridCols, gap: 8, fontSize: 10, fontWeight: 700, color: '#8a96aa', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0 2px' }}>
                <span>{duasCores ? 'Cor base' : 'Cor'}</span>
                {duasCores && <span>Cor secundária</span>}
                {duasCores && tresCores && <span>Cor terciária</span>}
                <span>Tamanho</span><span>SKU</span><span>Stock</span><span>Preço €</span>{tipo === 'filamento' && <span>Cor</span>}<span></span>
              </div>
              {variantes.map((v, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: gridCols, gap: 8, alignItems: 'center' }}>
                  <input style={s.input} list="pp3d-paleta-cores" value={v.cor} onChange={e => updVariante(i, { cor: e.target.value })} placeholder="Preto" />
                  {duasCores && <input style={s.input} list="pp3d-paleta-cores" value={v.cor_secundaria} onChange={e => updVariante(i, { cor_secundaria: e.target.value })} placeholder="Branco" />}
                  {duasCores && tresCores && <input style={s.input} list="pp3d-paleta-cores" value={v.cor_terciaria} onChange={e => updVariante(i, { cor_terciaria: e.target.value })} placeholder="Dourado" />}
                  <input style={s.input} value={v.tamanho} onChange={e => updVariante(i, { tamanho: e.target.value })} placeholder="M" />
                  <input style={s.input} value={v.sku} onChange={e => updVariante(i, { sku: e.target.value })} placeholder="SKU" />
                  <input style={s.input} value={v.stock} onChange={e => updVariante(i, { stock: parseInt(e.target.value, 10) || 0 })} inputMode="numeric" />
                  <input style={s.input} value={toEuros(v.preco_cents)} onChange={e => updVariante(i, { preco_cents: toCents(e.target.value) })} placeholder="herda" inputMode="decimal" />
                  {tipo === 'filamento' && (
                    <input type="color" title="Cor da amostra" value={v.cor_hex || '#888888'}
                      onChange={e => updVariante(i, { cor_hex: e.target.value })}
                      style={{ width: '100%', height: 40, background: 'transparent', border: '1px solid #1e293b', borderRadius: 8, padding: 2, cursor: 'pointer' }} />
                  )}
                  <button style={{ ...s.btnDanger, padding: '8px 0' }} onClick={() => rmVariante(i)} type="button" title="Remover">✕</button>
                </div>
              ))}
              <p style={{ fontSize: 12, color: '#8a96aa', margin: '4px 0 0' }}>Com variantes, o stock é por variante. Preço vazio herda o preço base.</p>
            </div>
          )}
        </div>

        {/* Disponibilidade & prazo */}
        <div style={{ ...s.card, marginBottom: 20 }}>
          <label style={{ ...s.label, marginBottom: 12 }}>Disponibilidade &amp; prazo de entrega</label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={sobEncomenda} onChange={e => setSobEncomenda(e.target.checked)} />
            <span style={{ fontSize: 14, color: '#cbd5e1' }}>Esta peça é feita por produção (sob encomenda)</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 16, cursor: 'pointer' }}>
            <input type="checkbox" checked={requerOrcamento} onChange={e => setRequerOrcamento(e.target.checked)} style={{ marginTop: 3 }} />
            <span style={{ fontSize: 14, color: '#cbd5e1' }}>
              Requer orçamento (preço não fixo — ex.: peça que varia muito de tamanho)
              <span style={{ display: 'block', fontSize: 12, color: '#8a96aa', marginTop: 2 }}>
                No carrinho fica "a orçamentar"; se a encomenda tiver alguma peça destas, o checkout vira pedido de orçamento. O preço acima passa a ser opcional (estimativa).
              </span>
            </span>
          </label>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderRadius: 10,
            background: prazo.tipo === 'stock' ? 'rgba(52,211,153,0.08)' : 'rgba(251,191,36,0.08)',
            border: `1px solid ${prazo.tipo === 'stock' ? 'rgba(52,211,153,0.3)' : 'rgba(251,191,36,0.3)'}`,
          }}>
            <span style={s.badge(
              prazo.tipo === 'stock' ? 'rgba(52,211,153,0.18)' : 'rgba(251,191,36,0.18)',
              prazo.tipo === 'stock' ? '#34d399' : '#fbbf24',
            )}>{prazo.label}</span>
            <span style={{ fontSize: 14, color: '#e2e8f0' }}>Envio em <strong>{prazo.dias}</strong></span>
          </div>
          <p style={{ fontSize: 12, color: '#8a96aa', margin: '10px 0 0' }}>
            Calculado: com stock e sem ser sob encomenda → prazo de stock; caso contrário → prazo de produção.
            Os prazos definem-se em <Link href="/admin/loja/definicoes" style={{ color: '#60a5fa' }}>Definições</Link>.
          </p>
        </div>

        {/* Fotos */}
        <div style={{ ...s.card, marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <label style={{ ...s.label, margin: 0 }}>Fotos</label>
            <label style={{ ...s.btnGhost, cursor: 'pointer' }}>
              {uploading ? 'A enviar…' : '+ Adicionar fotos'}
              <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={e => onFiles(e.target.files)} disabled={uploading} />
            </label>
          </div>
          {imagens.length === 0 ? (
            <p style={{ fontSize: 13, color: '#8a96aa' }}>Sem fotos. A primeira foto é a principal.</p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {imagens.map((img, i) => (
                <div key={img.id ?? img.url} style={{ position: 'relative', width: 120 }}>
                  <img src={img.url} alt="" style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 10, border: i === 0 ? '2px solid #3b82f6' : '1px solid #1e293b' }} />
                  {i === 0 && <span style={{ position: 'absolute', top: 6, left: 6, background: '#3b82f6', color: '#fff', fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 6 }}>PRINCIPAL</span>}
                  <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                    <button style={{ ...s.btnGhost, padding: '4px 8px', flex: 1 }} onClick={() => moveImagem(i, -1)} type="button" disabled={i === 0}>←</button>
                    <button style={{ ...s.btnGhost, padding: '4px 8px', flex: 1 }} onClick={() => moveImagem(i, 1)} type="button" disabled={i === imagens.length - 1}>→</button>
                    <button style={{ ...s.btnDanger, padding: '4px 8px' }} onClick={() => rmImagem(i)} type="button">✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 12 }}>
          <button style={s.btn} onClick={guardar} disabled={saving || uploading}>
            {saving ? 'A guardar…' : isEdit ? 'Guardar alterações' : 'Criar produto'}
          </button>
          <Link href="/admin/loja" style={s.btnGhost}>Cancelar</Link>
        </div>
      </div>
    </div>
  );
}
