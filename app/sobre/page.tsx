import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sobre nós',
  description:
    'Quem está por trás da PP3D.pt: impressão 3D personalizada, modelos paramétricos para makers e reparações PPtronica, a partir de Carnaxide, Lisboa.',
  alternates: { canonical: 'https://pp3d.pt/sobre' },
};

const AZUL = '#3b82f6';
const AMBAR = '#f59e0b';

type Bloco = { icone: string; titulo: string; texto: string; href: string; cta: string; cor: string };

const O_QUE_FAZEMOS: Bloco[] = [
  {
    icone: '🛍️',
    titulo: 'Loja',
    texto: 'Peças impressas em 3D, prontas ou personalizadas ao teu gosto, com envio ou entrega em mãos.',
    href: '/loja',
    cta: 'Ver a loja',
    cor: AZUL,
  },
  {
    icone: '🖨️',
    titulo: 'Makers',
    texto: 'Modelos paramétricos que ajustas no browser e descarregas em STL ou 3MF, além de ferramentas e filamentos para quem imprime.',
    href: '/makers',
    cta: 'Área de makers',
    cor: '#34d399',
  },
  {
    icone: '🔧',
    titulo: 'PPtronica',
    texto: 'Reparação de eletrónica, informática e impressoras 3D, com orçamento gratuito e sem compromisso.',
    href: '/eletronica',
    cta: 'Conhecer a PPtronica',
    cor: AMBAR,
  },
  {
    icone: '🏢',
    titulo: 'Empresas e lojas',
    texto: 'Peças com o logótipo da tua empresa e parcerias de revenda com lojas, incluindo artigos exclusivos.',
    href: '/empresas',
    cta: 'Catálogo para empresas',
    cor: '#a78bfa',
  },
];

const COMPROMISSOS = [
  'Só vendemos modelos próprios ou com licença comercial — respeitamos o trabalho de quem desenha.',
  'Cada peça é impressa por nós, em Portugal.',
  'Preços à vista e fatura em todas as compras.',
  'Resposta humana: falas diretamente com quem desenha, imprime e repara.',
];

const card: React.CSSProperties = {
  background: '#0f172a',
  border: '1px solid #1e293b',
  borderRadius: 16,
  padding: 24,
  display: 'flex',
  flexDirection: 'column',
};

const h2: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 800,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: AZUL,
  margin: '0 0 16px',
};

const paragrafo: React.CSSProperties = { fontSize: 15.5, color: '#94a3b8', lineHeight: 1.8, margin: '0 0 14px' };

export default function SobrePage() {
  return (
    <main style={{ background: '#080c10', minHeight: '100vh', color: '#f1f5f9' }}>
      {/* Hero */}
      <div style={{ maxWidth: 820, margin: '0 auto', padding: '72px 32px 48px', textAlign: 'center' }}>
        <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.18em', textTransform: 'uppercase', color: AZUL, marginBottom: 14 }}>
          Sobre nós
        </p>
        <h1 style={{ fontSize: 'clamp(30px,5vw,48px)', fontWeight: 900, letterSpacing: '-0.03em', margin: '0 0 16px', lineHeight: 1.1 }}>
          Personalizado por ti,<br />
          <span style={{ color: AZUL }}>impresso para ti.</span>
        </h1>
        <p style={{ fontSize: 16, color: '#8a96aa', lineHeight: 1.7, maxWidth: 580, margin: '0 auto' }}>
          A PP3D.pt é um projeto português de impressão 3D, sediado em Carnaxide, Lisboa. Criamos peças únicas,
          desenvolvemos modelos que qualquer pessoa pode personalizar e reparamos os equipamentos de quem cria.
        </p>
      </div>

      <div style={{ maxWidth: 820, margin: '0 auto', padding: '0 32px 80px', display: 'flex', flexDirection: 'column', gap: 56 }}>
        {/* Quem sou */}
        <section>
          <h2 style={h2}>Quem está por trás</h2>
          <div style={{ ...card, flexDirection: 'row', gap: 22, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div
              aria-hidden
              style={{
                width: 72, height: 72, borderRadius: '50%', flexShrink: 0,
                background: 'linear-gradient(135deg,#1e3a8a,#3b82f6)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 30, fontWeight: 900, color: '#fff',
              }}
            >
              P
            </div>
            <div style={{ flex: 1, minWidth: 240 }}>
              <h3 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px' }}>Pedro</h3>
              <p style={{ fontSize: 13, color: AZUL, fontWeight: 700, margin: '0 0 14px' }}>Fundador · programador e maker</p>
              <p style={paragrafo}>
                Sou programador e maker. A PP3D nasceu da vontade de juntar as duas coisas: escrevo o código da
                plataforma, desenho os modelos paramétricos e imprimo cada peça que sai daqui.
              </p>
              <p style={{ ...paragrafo, margin: 0 }}>
                Com a PPtronica levo a mesma atenção ao detalhe para a reparação de eletrónica e de impressoras 3D.
                Quem tem uma impressora parada sabe como isso custa — e eu também.
              </p>
            </div>
          </div>
        </section>

        {/* O que fazemos */}
        <section>
          <h2 style={h2}>O que fazemos</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 16 }}>
            {O_QUE_FAZEMOS.map(b => (
              <div key={b.titulo} style={card}>
                <div style={{ fontSize: 32, marginBottom: 12 }}>{b.icone}</div>
                <h3 style={{ fontSize: 18, fontWeight: 800, margin: '0 0 8px' }}>{b.titulo}</h3>
                <p style={{ fontSize: 14, color: '#94a3b8', lineHeight: 1.7, margin: '0 0 18px', flex: 1 }}>{b.texto}</p>
                <Link href={b.href} style={{ color: b.cor, fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>
                  {b.cta} →
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Compromissos */}
        <section>
          <h2 style={h2}>Os nossos compromissos</h2>
          <div style={{ ...card, padding: '8px 24px' }}>
            {COMPROMISSOS.map((c, i) => (
              <div
                key={c}
                style={{
                  display: 'flex', gap: 12, alignItems: 'flex-start', padding: '14px 0',
                  borderBottom: i === COMPROMISSOS.length - 1 ? 'none' : '1px solid #1e293b',
                }}
              >
                <span style={{ color: '#34d399', fontWeight: 900 }}>✓</span>
                <span style={{ fontSize: 14.5, color: '#cbd5e1', lineHeight: 1.6 }}>{c}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Contacto */}
        <section style={{ textAlign: 'center' }}>
          <h2 style={{ ...h2, textAlign: 'center' }}>Fala connosco</h2>
          <p style={{ fontSize: 15, color: '#94a3b8', lineHeight: 1.7, margin: '0 auto 24px', maxWidth: 520 }}>
            Tens uma ideia, uma encomenda especial ou uma impressora que precisa de ajuda? Escreve-nos.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <a
              href="mailto:pp3d.pt@gmail.com"
              style={{ padding: '14px 28px', background: '#2563eb', color: '#fff', borderRadius: 12, fontSize: 15, fontWeight: 700, textDecoration: 'none' }}
            >
              pp3d.pt@gmail.com
            </a>
            <a
              href="https://www.instagram.com/pp3d.pt/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ padding: '14px 28px', background: 'transparent', color: '#93c5fd', border: '1px solid #1e40af', borderRadius: 12, fontSize: 15, fontWeight: 700, textDecoration: 'none' }}
            >
              📷 Instagram
            </a>
          </div>
        </section>
      </div>
    </main>
  );
}
