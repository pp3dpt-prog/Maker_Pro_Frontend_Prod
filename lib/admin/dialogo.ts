'use client';
// Janelas de confirmação/aviso dentro da própria página (em vez de confirm()/alert() do browser,
// que o browser pode bloquear sem mostrar nada — e aí os botões de apagar deixam de fazer efeito).

type Opcoes = { ok?: string; cancelar?: string; perigo?: boolean };

function abrir(mensagem: string, comCancelar: boolean, o: Opcoes = {}): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false);
  return new Promise(resolve => {
    const fundo = document.createElement('div');
    fundo.setAttribute('role', 'dialog');
    fundo.setAttribute('aria-modal', 'true');
    Object.assign(fundo.style, {
      position: 'fixed', inset: '0', zIndex: '10000', background: 'rgba(2,6,23,0.7)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
    });
    const caixa = document.createElement('div');
    Object.assign(caixa.style, {
      background: '#0f172a', border: '1px solid #1e293b', borderRadius: '14px', padding: '20px',
      maxWidth: '460px', width: '100%', color: '#e2e8f0', fontSize: '14px', lineHeight: '1.5',
      boxShadow: '0 20px 50px rgba(0,0,0,0.5)', fontFamily: 'inherit',
    });
    const texto = document.createElement('div');
    texto.style.whiteSpace = 'pre-wrap';
    texto.textContent = mensagem;
    const botoes = document.createElement('div');
    Object.assign(botoes.style, { display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '18px' });

    const botao = (rotulo: string, principal: boolean) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = rotulo;
      Object.assign(b.style, {
        padding: '9px 16px', borderRadius: '8px', fontSize: '14px', fontWeight: '600', cursor: 'pointer',
        border: principal ? 'none' : '1px solid #334155',
        background: principal ? (o.perigo ? '#dc2626' : '#2563eb') : 'transparent',
        color: principal ? '#fff' : '#cbd5e1',
      });
      return b;
    };

    const fechar = (v: boolean) => {
      document.removeEventListener('keydown', teclas, true);
      fundo.remove();
      resolve(v);
    };
    const teclas = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); fechar(false); }
      if (e.key === 'Enter') { e.preventDefault(); fechar(true); }
    };

    if (comCancelar) {
      const c = botao(o.cancelar ?? 'Cancelar', false);
      c.onclick = () => fechar(false);
      botoes.appendChild(c);
    }
    const ok = botao(o.ok ?? 'OK', true);
    ok.onclick = () => fechar(true);
    botoes.appendChild(ok);

    fundo.onclick = e => { if (e.target === fundo) fechar(false); };
    caixa.append(texto, botoes);
    fundo.appendChild(caixa);
    document.body.appendChild(fundo);
    document.addEventListener('keydown', teclas, true);
    ok.focus();
  });
}

/** Pergunta sim/não numa janela da página. Devolve true se o utilizador confirmar. */
export const confirmar = (mensagem: string, o?: Opcoes) => abrir(mensagem, true, o);

/** Aviso com um só botão. */
export const avisar = (mensagem: string) => abrir(mensagem, false).then(() => undefined);
