'use client';
// Novo registo (admin): reparação ou encomenda feita à mão, do zero ou a partir de um pedido (?de=<id>).
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ESTADOS_PEDIDO } from '@/components/admin/pedidos/NotasPedido';
import { avisar } from '@/lib/admin/dialogo';
import { CamposAparelho } from '@/components/admin/pedidos/AparelhoPedido';
import { ProcurarCliente, ContaAssociada, CamposContacto, type Conta, type Contacto } from '@/components/admin/pedidos/ClientePedido';

const input: React.CSSProperties = {
  width: '100%', background: '#080c10', border: '1px solid #1e293b', borderRadius: 8,
  padding: '10px 12px', color: '#f1f5f9', fontSize: 14, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit',
};
const label: React.CSSProperties = {
  display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8a96aa', marginBottom: 6,
};
const card: React.CSSProperties = { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 14, padding: 24, marginBottom: 20 };

function Campo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <div><label style={label}>{titulo}</label>{children}</div>;
}

function NovoRegisto() {
  const router = useRouter();
  const de = useSearchParams().get('de');
  const [f, setF] = useState({
    tipo: 'reparacao', estado: 'pendente_orcamento', equipamento: '', design_nome: '', problema_descricao: '',
    contacto_nome: '', contacto_email: '', contacto_telefone: '', empresa: '', morada: '', notas: '', preco_estimado: '',
    aparelho_marca: '', aparelho_modelo: '', aparelho_numero_serie: '', aparelho_acessorios: [] as string[], apontamentos: '',
  });
  const [origemNome, setOrigemNome] = useState('');
  const [conta, setConta] = useState<Conta | null>(null);
  const contacto: Contacto = { nome: f.contacto_nome, email: f.contacto_email, telefone: f.contacto_telefone, empresa: f.empresa, morada: f.morada };
  const setContacto = (p: Partial<Contacto>) => setF(x => ({
    ...x,
    ...(p.nome !== undefined ? { contacto_nome: p.nome } : {}), ...(p.email !== undefined ? { contacto_email: p.email } : {}),
    ...(p.telefone !== undefined ? { contacto_telefone: p.telefone } : {}), ...(p.empresa !== undefined ? { empresa: p.empresa } : {}),
    ...(p.morada !== undefined ? { morada: p.morada } : {}),
  }));
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF(p => ({ ...p, [k]: e.target.value }));

  // A partir de um pedido: preenche com os dados do cliente e da peça/equipamento
  useEffect(() => {
    if (!de) return;
    fetch(`/api/admin/pedido/${de}/cliente`).then(r => r.ok ? r.json() : null).then(j => { if (j?.conta) setConta(j.conta); });
    fetch(`/api/admin/pedido/${de}`).then(r => r.ok ? r.json() : null).then(j => {
      const p = j?.pedido;
      if (!p) return;
      setOrigemNome(p.design_nome ?? p.equipamento ?? p.id.slice(0, 8).toUpperCase());
      setF(x => ({
        ...x,
        equipamento: p.equipamento ?? p.design_nome ?? '',
        aparelho_marca: p.aparelho_marca ?? '', aparelho_modelo: p.aparelho_modelo ?? '',
        aparelho_numero_serie: p.aparelho_numero_serie ?? '', aparelho_acessorios: p.aparelho_acessorios ?? [],
        problema_descricao: p.problema_descricao ?? '',
        contacto_nome: p.contacto_nome ?? '', contacto_email: p.contacto_email ?? '', contacto_telefone: p.contacto_telefone ?? '',
        empresa: p.empresa ?? '', morada: p.morada_envio ?? p.morada_faturacao ?? '',
        preco_estimado: p.preco_estimado != null ? String(p.preco_estimado) : '',
        estado: p.estado === 'aceite' ? 'em_producao' : 'pendente_orcamento',
      }));
    });
  }, [de]);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setErro(''); setAGuardar(true);
    const res = await fetch('/api/admin/pedidos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...f, origem_id: de || undefined, conta_id: conta?.id }),
    });
    const j = await res.json().catch(() => ({}));
    setAGuardar(false);
    if (!res.ok) { setErro(j.error || 'Erro ao criar o registo.'); return; }
    if (j.semConta) await avisar(`Registo criado. Não há nenhuma conta no pp3d.pt com o email ${f.contacto_email || '(sem email)'}, por isso este registo não aparece em nenhum dashboard de cliente — só no admin. Podes continuar a enviar-lhe as notas por email.`);
    router.push(`/admin/pedidos/${j.id}`);
  }

  const rep = f.tipo === 'reparacao';
  return (
    <div style={{ minHeight: '100vh', background: '#080c10', color: '#f1f5f9', fontFamily: 'Inter, Arial, sans-serif', padding: '40px 24px' }}>
      <form onSubmit={guardar} style={{ maxWidth: 760, margin: '0 auto' }}>
        <Link href={de ? `/admin/pedidos/${de}` : '/admin/pedidos'} style={{ color: '#8a96aa', fontSize: 13, textDecoration: 'none' }}>
          ← {de ? 'Voltar ao pedido' : 'Todos os pedidos'}
        </Link>
        <h1 style={{ margin: '8px 0 4px', fontSize: 26, fontWeight: 800 }}>Novo registo</h1>
        <p style={{ margin: '0 0 24px', color: '#8a96aa', fontSize: 14 }}>
          {de ? <>A partir do pedido <strong style={{ color: '#cbd5e1' }}>{origemNome || '…'}</strong> — os dois ficam ligados nas notas.</> : 'Reparação ou encomenda registada por ti (ex.: cliente ao balcão ou por telefone).'}
        </p>

        <div style={card}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Campo titulo="Tipo">
              <select value={f.tipo} onChange={set('tipo')} style={input}>
                <option value="reparacao">🔧 Reparação</option>
                <option value="encomenda">📦 Encomenda / peça</option>
              </select>
            </Campo>
            <Campo titulo="Estado inicial">
              <select value={f.estado} onChange={set('estado')} style={input}>
                {ESTADOS_PEDIDO.map(e => <option key={e.valor} value={e.valor}>{e.label}</option>)}
              </select>
            </Campo>
            {!rep && (
              <Campo titulo="Peça / design *">
                <input value={f.design_nome} onChange={set('design_nome')} style={input} placeholder="Ex.: Suporte de telemóvel" required />
              </Campo>
            )}
            <Campo titulo="Preço estimado (€)">
              <input type="number" step="0.01" min="0" value={f.preco_estimado} onChange={set('preco_estimado')} style={input} placeholder="opcional" />
            </Campo>
          </div>
          {!rep && (
            <div style={{ marginTop: 16 }}>
              <Campo titulo="Descrição">
                <textarea value={f.problema_descricao} onChange={set('problema_descricao')} rows={3} style={{ ...input, resize: 'vertical' }} />
              </Campo>
            </div>
          )}
        </div>

        {rep && (
          <div style={card}>
            <h3 style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8a96aa' }}>🔧 Aparelho</h3>
            <CamposAparelho obrigatorio v={f} set={p => setF(x => ({ ...x, ...p }))} />
            <div style={{ marginTop: 16 }}>
              <Campo titulo="Apontamentos técnicos (só tu vês)">
                <textarea value={f.apontamentos} onChange={set('apontamentos')} rows={3} style={{ ...input, resize: 'vertical' }}
                  placeholder="Estado em que chegou, riscos, peças em falta…" />
              </Campo>
            </div>
          </div>
        )}

        <div style={card}>
          <h3 style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8a96aa' }}>👤 Cliente</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <ProcurarCliente
              onConta={c => { setConta(c); setContacto({ nome: f.contacto_nome || c.nome || c.email, email: c.email || f.contacto_email }); }}
              onContacto={c => setContacto(c)} />
            <ContaAssociada conta={conta} onRemover={() => setConta(null)} />
            <CamposContacto v={contacto} set={setContacto} />
          </div>
          <div style={{ marginTop: 16 }}>
            <Campo titulo="Notas"><textarea value={f.notas} onChange={set('notas')} rows={3} style={{ ...input, resize: 'vertical' }} /></Campo>
          </div>
        </div>

        {erro && <p style={{ color: '#f87171', fontSize: 14 }}>{erro}</p>}
        <button type="submit" disabled={aGuardar}
          style={{ padding: '14px 24px', background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
          {aGuardar ? 'A criar…' : 'Criar registo'}
        </button>
      </form>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><NovoRegisto /></Suspense>;
}
