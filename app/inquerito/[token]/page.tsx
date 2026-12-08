'use client';
// Inquérito público de feedback (PP3D ou PPtronica, conforme o token) — perguntas rápidas sobre motivos, preço e atendimento, sem conta.

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

interface Dados {
  marca: 'pp3d' | 'pptronica';
  situacao: 'recusou' | 'sem_resposta' | 'questao';
  primeiro_nome: string | null;
  assunto: string | null;
  respondido: boolean;
  motivos: { id: string; label: string }[];
  como_conheceu: { id: string; label: string }[];
  preco_orcamento: number | null;
  procurava: { id: string; label: string }[];
  resolveu: { id: string; label: string }[];
}

type Estado = 'a_carregar' | 'formulario' | 'a_enviar' | 'obrigado' | 'ja_respondido' | 'nao_encontrado';

const TEMA = {
  pp3d: { nome: 'PP3D', cor: '#2563eb', claro: '#eff6ff', borda: '#bfdbfe', emoji: '🖨️' },
  pptronica: { nome: 'PPtronica', cor: '#0891b2', claro: '#ecfeff', borda: '#a5f3fc', emoji: '🔧' },
};

export default function InqueritoPage() {
  const { token } = useParams<{ token: string }>();
  const [estado, setEstado] = useState<Estado>('a_carregar');
  const [d, setD] = useState<Dados | null>(null);
  const [motivos, setMotivos] = useState<string[]>([]);
  const [avancar, setAvancar] = useState('');
  const [comentario, setComentario] = useState('');
  const [avaliacao, setAvaliacao] = useState(0);
  const [contacto, setContacto] = useState(false);
  const [comoConheceu, setComoConheceu] = useState('');
  const [comoOutro, setComoOutro] = useState('');
  const [precoJusto, setPrecoJusto] = useState('');
  const [maisBarato, setMaisBarato] = useState<boolean | null>(null);
  const [precoConc, setPrecoConc] = useState('');
  const [ondeConc, setOndeConc] = useState('');
  const [procurava, setProcurava] = useState('');
  const [resolveu, setResolveu] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => {
    fetch(`/api/inquerito/${token}`).then(async r => {
      if (!r.ok) return setEstado('nao_encontrado');
      const j: Dados = await r.json();
      setD(j);
      setEstado(j.respondido ? 'ja_respondido' : 'formulario');
    }).catch(() => setEstado('nao_encontrado'));
  }, [token]);

  const t = TEMA[d?.marca ?? 'pp3d'];

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (!motivos.length && !avancar.trim() && !comentario.trim() && !avaliacao && !comoConheceu && !precoJusto.trim() && maisBarato === null && !procurava && !resolveu) {
      setErro('Responda pelo menos a uma pergunta. 🙂');
      return;
    }
    setEstado('a_enviar');
    const r = await fetch(`/api/inquerito/${token}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivos, o_que_faria_avancar: avancar, comentario, avaliacao: avaliacao || undefined, aceita_contacto: contacto, como_conheceu: comoConheceu || undefined, como_conheceu_outro: comoOutro,
        preco_justo: precoJusto.trim() || undefined, encontrou_mais_barato: maisBarato, preco_concorrencia: precoConc.trim() || undefined, onde_concorrencia: ondeConc, procurava: procurava || undefined, resolveu: resolveu || undefined }),
    }).catch(() => null);
    if (r?.ok) return setEstado('obrigado');
    const j = await r?.json().catch(() => null);
    if (j?.error === 'already_answered') return setEstado('ja_respondido');
    setErro(j?.error ?? 'Erro de ligação. Tente novamente.');
    setEstado('formulario');
  }

  const pagina: React.CSSProperties = { minHeight: '100vh', background: '#f8fafc', color: '#0f172a', fontFamily: 'Inter, Arial, sans-serif', padding: '32px 16px' };
  const cartao: React.CSSProperties = { maxWidth: 560, margin: '0 auto', background: '#fff', borderRadius: 18, border: '1px solid #e2e8f0', boxShadow: '0 10px 30px rgba(15,23,42,0.06)', padding: '28px 24px' };
  const pergunta: React.CSSProperties = { fontSize: 16, fontWeight: 700, margin: '24px 0 10px' };
  const caixa: React.CSSProperties = { width: '100%', boxSizing: 'border-box', border: '1px solid #cbd5e1', borderRadius: 10, padding: '10px 12px', fontSize: 15, fontFamily: 'inherit', resize: 'vertical' };

  const Cabecalho = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
      <span style={{ fontSize: 26 }}>{t.emoji}</span>
      <span style={{ fontWeight: 800, fontSize: 18, color: t.cor }}>{t.nome}</span>
    </div>
  );

  if (estado === 'a_carregar') return <div style={pagina}><div style={{ ...cartao, textAlign: 'center', color: '#64748b' }}>A carregar…</div></div>;

  if (estado === 'nao_encontrado') return (
    <div style={pagina}><div style={{ ...cartao, textAlign: 'center' }}>
      <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>Inquérito não encontrado</h1>
      <p style={{ color: '#64748b', margin: 0 }}>O link pode estar incompleto. Se quiser deixar a sua opinião, escreva-nos para pp3d.pt@gmail.com.</p>
    </div></div>
  );

  if (estado === 'obrigado' || estado === 'ja_respondido') return (
    <div style={pagina}><div style={{ ...cartao, textAlign: 'center' }}>
      <Cabecalho />
      <div style={{ fontSize: 44, marginBottom: 8 }}>🙏</div>
      <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>{estado === 'obrigado' ? 'Muito obrigado!' : 'Já tínhamos a sua resposta'}</h1>
      <p style={{ color: '#475569', margin: '0 0 20px' }}>
        {estado === 'obrigado' ? 'A sua resposta ajuda-nos mesmo a melhorar. Lemos todas, uma a uma.' : 'Obrigado por nos ter ajudado.'}
      </p>
      <a href={d?.marca === 'pptronica' ? '/eletronica' : '/'} style={{ color: t.cor, fontWeight: 600 }}>Visitar {t.nome}</a>
    </div></div>
  );

  const isPT = d?.marca === 'pptronica';
  const intro = isPT
    ? 'Há pouco tempo falou connosco e não voltámos a ter notícias. Sem pressão nenhuma — só queremos perceber como correu e o que podíamos ter feito melhor.'
    : d?.situacao === 'recusou'
    ? 'Vimos que decidiu não avançar com o orçamento — não faz mal nenhum! Só queremos perceber porquê, para fazermos melhor.'
    : d?.situacao === 'sem_resposta'
      ? 'Enviámos-lhe um orçamento e não voltámos a ter notícias. Sem pressão — só queremos perceber o que podíamos ter feito melhor.'
      : 'Há pouco tempo falou connosco. Queremos saber como correu e o que podíamos ter feito melhor.';

  return (
    <div style={pagina}>
      <form style={cartao} onSubmit={enviar}>
        <Cabecalho />
        <h1 style={{ fontSize: 22, margin: '0 0 8px', lineHeight: 1.3 }}>
          {d?.primeiro_nome ? `${d.primeiro_nome}, pode ajudar-nos a melhorar?` : 'Pode ajudar-nos a melhorar?'}
        </h1>
        <p style={{ color: '#475569', margin: 0, lineHeight: 1.6 }}>
          {intro}{d?.assunto ? <> <br /><span style={{ fontSize: 13, color: '#64748b' }}>Sobre: {d.assunto}</span></> : null}
        </p>
        <p style={{ color: '#94a3b8', fontSize: 13, margin: '8px 0 0' }}>Cerca de 1 minuto · todas as perguntas são opcionais</p>

{isPT ? (<>
        <p style={pergunta}>1. O que procurava quando falou connosco?</p>
        <div style={{ display: 'grid', gap: 8 }}>
          {d?.procurava.map(o => {
            const on = procurava === o.id;
            return (
              <label key={o.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 12px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${on ? t.cor : '#e2e8f0'}`, background: on ? t.claro : '#fff', fontSize: 15 }}>
                <input type="radio" name="procurava" checked={on} onChange={() => setProcurava(o.id)} style={{ accentColor: t.cor, width: 18, height: 18 }} />
                {o.label}
              </label>
            );
          })}
        </div>

        <p style={pergunta}>2. Conseguiu resolver?</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {d?.resolveu.map(o => {
            const on = resolveu === o.id;
            return (
              <button key={o.id} type="button" onClick={() => setResolveu(on ? '' : o.id)}
                style={{ padding: '8px 14px', borderRadius: 999, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', border: `1px solid ${on ? t.cor : '#cbd5e1'}`, background: on ? t.claro : '#fff', color: on ? t.cor : '#334155', fontWeight: on ? 700 : 500 }}>
                {o.label}
              </button>
            );
          })}
        </div>

        <p style={pergunta}>3. O que o(a) fez não continuar connosco? <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 13 }}>(pode escolher vários)</span></p>
        <div style={{ display: 'grid', gap: 8 }}>
          {d?.motivos.map(m => {
            const on = motivos.includes(m.id);
            return (
              <label key={m.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 12px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${on ? t.cor : '#e2e8f0'}`, background: on ? t.claro : '#fff', fontSize: 15 }}>
                <input type="checkbox" checked={on} onChange={() => setMotivos(v => on ? v.filter(x => x !== m.id) : [...v, m.id])} style={{ accentColor: t.cor, width: 18, height: 18 }} />
                {m.label}
              </label>
            );
          })}
        </div>

        </>) : (<>
        <p style={pergunta}>1. O que pesou mais na sua decisão? <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 13 }}>(pode escolher vários)</span></p>
        <div style={{ display: 'grid', gap: 8 }}>
          {d?.motivos.map(m => {
            const on = motivos.includes(m.id);
            return (
              <label key={m.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 12px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${on ? t.cor : '#e2e8f0'}`, background: on ? t.claro : '#fff', fontSize: 15 }}>
                <input type="checkbox" checked={on} onChange={() => setMotivos(v => on ? v.filter(x => x !== m.id) : [...v, m.id])} style={{ accentColor: t.cor, width: 18, height: 18 }} />
                {m.label}
              </label>
            );
          })}
        </div>

        <p style={pergunta}>2. {d?.marca === 'pptronica' ? 'Que preço lhe teria parecido justo para a reparação?' : 'Que preço lhe teria parecido justo?'}</p>
        {d?.preco_orcamento != null && (
          <p style={{ margin: '0 0 8px', fontSize: 14, color: '#475569' }}>O nosso orçamento foi de <strong>{Number(d.preco_orcamento).toFixed(2).replace('.', ',')} €</strong>.</p>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input inputMode="decimal" style={{ ...caixa, maxWidth: 160 }} value={precoJusto} onChange={e => setPrecoJusto(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="Ex.: 15" />
          <span style={{ fontSize: 15, color: '#475569' }}>€</span>
        </div>

        <p style={pergunta}>3. {d?.marca === 'pptronica' ? 'Encontrou reparação mais barata noutro sítio?' : 'Encontrou mais barato noutro sítio?'}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          {([[true, 'Sim'], [false, 'Não']] as const).map(([v, l]) => {
            const on = maisBarato === v;
            return (
              <button key={l} type="button" onClick={() => setMaisBarato(on ? null : v)}
                style={{ padding: '8px 20px', borderRadius: 999, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', border: `1px solid ${on ? t.cor : '#cbd5e1'}`, background: on ? t.claro : '#fff', color: on ? t.cor : '#334155', fontWeight: on ? 700 : 500 }}>
                {l}
              </button>
            );
          })}
        </div>
        {maisBarato && (
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input inputMode="decimal" style={{ ...caixa, maxWidth: 160 }} value={precoConc} onChange={e => setPrecoConc(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="Quanto?" />
              <span style={{ fontSize: 15, color: '#475569' }}>€</span>
            </div>
            <input style={caixa} value={ondeConc} onChange={e => setOndeConc(e.target.value)} maxLength={200} placeholder={d?.marca === 'pptronica' ? 'Onde? (outra loja de reparação, assistência da marca…)' : 'Onde? (loja, site, marketplace…)'} />
          </div>
        )}

        <p style={pergunta}>4. O que o(a) teria feito avançar connosco?</p>
        <textarea rows={3} style={caixa} value={avancar} onChange={e => setAvancar(e.target.value)} maxLength={1000}
          placeholder={d?.marca === 'pptronica' ? 'Ex.: um preço até X €, reparação mais rápida, recolha em casa, garantia…' : 'Ex.: um preço até X €, um prazo mais curto, mais explicação sobre o orçamento…'} />

        </>)}

        <p style={pergunta}>{isPT ? '4. A nossa resposta foi útil?' : '5. Como avalia o nosso atendimento?'}</p>
        <div style={{ display: 'flex', gap: 6 }}>
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" onClick={() => setAvaliacao(n === avaliacao ? 0 : n)} aria-label={`${n} estrelas`}
              style={{ fontSize: 30, background: 'none', border: 'none', cursor: 'pointer', color: n <= avaliacao ? '#f59e0b' : '#cbd5e1', padding: 2 }}>★</button>
          ))}
        </div>

        <p style={pergunta}>{isPT ? '5.' : '6.'} Como nos conheceu?</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {d?.como_conheceu.map(c => {
            const on = comoConheceu === c.id;
            return (
              <button key={c.id} type="button" onClick={() => setComoConheceu(on ? '' : c.id)}
                style={{ padding: '8px 14px', borderRadius: 999, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', border: `1px solid ${on ? t.cor : '#cbd5e1'}`, background: on ? t.claro : '#fff', color: on ? t.cor : '#334155', fontWeight: on ? 700 : 500 }}>
                {c.label}
              </button>
            );
          })}
        </div>
        {comoConheceu === 'outro' && (
          <input style={{ ...caixa, marginTop: 10 }} value={comoOutro} onChange={e => setComoOutro(e.target.value)} maxLength={200} placeholder="Onde nos encontrou?" />
        )}

        <p style={pergunta}>{isPT ? '6. O que podíamos ter feito melhor?' : 'Mais alguma coisa que nos queira dizer?'}</p>
        <textarea rows={3} style={caixa} value={comentario} onChange={e => setComentario(e.target.value)} maxLength={1500} placeholder="Opcional" />

        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 18, fontSize: 14, color: '#334155', cursor: 'pointer' }}>
          <input type="checkbox" checked={contacto} onChange={e => setContacto(e.target.checked)} style={{ accentColor: t.cor, width: 18, height: 18, marginTop: 1 }} />
          {isPT ? 'Gostava que voltassem a falar comigo sobre isto.' : 'Aceito que me contactem com uma nova proposta, tendo em conta o que respondi.'}
        </label>

        {erro && <p style={{ color: '#dc2626', margin: '14px 0 0', fontSize: 14 }}>{erro}</p>}

        <button type="submit" disabled={estado === 'a_enviar'}
          style={{ marginTop: 22, width: '100%', padding: '14px', borderRadius: 12, border: 'none', background: t.cor, color: '#fff', fontSize: 16, fontWeight: 700, cursor: estado === 'a_enviar' ? 'wait' : 'pointer' }}>
          {estado === 'a_enviar' ? 'A enviar…' : 'Enviar respostas'}
        </button>
        <p style={{ color: '#94a3b8', fontSize: 12, margin: '12px 0 0', textAlign: 'center' }}>
          As respostas são usadas só pela {t.nome} para melhorar o serviço.
        </p>
      </form>
    </div>
  );
}
