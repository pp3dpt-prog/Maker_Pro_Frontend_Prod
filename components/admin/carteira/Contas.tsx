'use client';

// 💰 Contas da carteira: conta principal (receitas e despesas) e investimentos/poupança.
// Saldo inicial por conta + transferências entre contas (ou de/para fora: juros, levantamentos).
import { useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { s, eur } from '@/app/admin/loja/_ui';
import { confirmar, avisar } from '@/lib/admin/dialogo';

export type Conta = {
  id: string; nome: string; tipo: 'principal' | 'poupanca'; saldo_inicial_cents: number; saldo_inicial_data: string;
  notas: string | null; ordem: number; ativo: boolean;
};
export type Transferencia = {
  id: string; data: string; de_conta_id: string | null; para_conta_id: string | null; valor_cents: number; descricao: string | null;
};
export type Saldo = { conta: Conta; total: number; entrou: number; saiu: number; tIn: number; tOut: number };
type Painel = null | 'transferir' | { editar: Conta | null };

const hoje = () => new Date().toISOString().slice(0, 10);
const dataPt = (d: string) => new Date(d).toLocaleDateString('pt-PT');
const FORA = '__fora';

export default function Contas({ saldos, total, transf, contas, painel, setPainel, onChange }: {
  saldos: Saldo[]; total: number; transf: Transferencia[]; contas: Conta[];
  painel: Painel; setPainel: (p: Painel) => void; onChange: () => void;
}) {
  const [verMov, setVerMov] = useState(false);
  const nome = (id: string | null) => (id ? contas.find(c => c.id === id)?.nome ?? '?' : 'Fora (juros, levantamento…)');

  async function apagarTransf(t: Transferencia) {
    if (!await confirmar(`Apagar a transferência de ${eur(t.valor_cents)} (${nome(t.de_conta_id)} → ${nome(t.para_conta_id)})?`)) return;
    const { error } = await supabase.from('prod_carteira_transferencias').delete().eq('id', t.id);
    if (error) void avisar('Erro: ' + error.message); else onChange();
  }

  return (
    <div style={{ ...s.card, padding: 18, marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontSize: 15 }}>💰 Contas</h3>
        <span style={{ fontSize: 13, color: '#8a96aa' }}>Total: <b style={{ color: total >= 0 ? '#34d399' : '#f87171' }}>{eur(total)}</b></span>
        <div style={{ flex: 1 }} />
        <button style={s.btnGhost} onClick={() => setPainel(painel === 'transferir' ? null : 'transferir')}>↔ Transferir / juros</button>
        <button style={s.btnGhost} onClick={() => setPainel({ editar: null })}>+ Conta</button>
        {transf.length > 0 && <button style={s.btnGhost} onClick={() => setVerMov(v => !v)}>{verMov ? 'Esconder' : 'Ver'} transferências</button>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
        {saldos.map(x => (
          <div key={x.conta.id} onClick={() => setPainel({ editar: x.conta })}
            style={{ padding: 14, borderRadius: 12, background: '#0a1120', border: `1px solid ${x.conta.tipo === 'principal' ? '#1d4ed8' : '#854d0e'}`, cursor: 'pointer' }}>
            <div style={{ fontSize: 12, color: '#8a96aa', fontWeight: 700 }}>{x.conta.tipo === 'principal' ? '🏦' : '📈'} {x.conta.nome}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: x.total >= 0 ? '#f1f5f9' : '#f87171', margin: '4px 0' }}>{eur(x.total)}</div>
            <div style={{ fontSize: 11, color: '#64748b', lineHeight: 1.5 }}>
              inicial {eur(x.conta.saldo_inicial_cents)} ({dataPt(x.conta.saldo_inicial_data)})
              {x.conta.tipo === 'principal' && <> · +{eur(x.entrou)} recebido · −{eur(x.saiu)} pago</>}
              {(x.tIn > 0 || x.tOut > 0) && <> · transf. +{eur(x.tIn)} −{eur(x.tOut)}</>}
            </div>
            {x.conta.notas && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{x.conta.notas}</div>}
          </div>
        ))}
        {saldos.length === 0 && <p style={{ color: '#8a96aa', fontSize: 13, margin: 0 }}>Cria a primeira conta com o saldo inicial.</p>}
      </div>

      {painel === 'transferir' && <FormTransferencia contas={contas} onDone={() => { setPainel(null); onChange(); }} />}
      {painel && typeof painel === 'object' && (
        <FormConta conta={painel.editar} temPrincipal={contas.some(c => c.tipo === 'principal')} onDone={() => { setPainel(null); onChange(); }} onCancel={() => setPainel(null)} />
      )}

      {verMov && transf.length > 0 && (
        <table style={{ ...s.table, marginTop: 12 }}>
          <tbody>
            {transf.map(t => (
              <tr key={t.id}>
                <td style={{ ...s.td, padding: '6px 10px', width: 100 }}>{dataPt(t.data)}</td>
                <td style={{ ...s.td, padding: '6px 10px' }}>{nome(t.de_conta_id)} → {nome(t.para_conta_id)}{t.descricao && <span style={{ color: '#8a96aa' }}> · {t.descricao}</span>}</td>
                <td style={{ ...s.td, padding: '6px 10px', textAlign: 'right', fontWeight: 700 }}>{eur(t.valor_cents)}</td>
                <td style={{ ...s.td, padding: '6px 10px', width: 30 }}>
                  <button onClick={() => apagarTransf(t)} title="Apagar" style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}>🗑</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function FormConta({ conta, temPrincipal, onDone, onCancel }: { conta: Conta | null; temPrincipal: boolean; onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({
    nome: conta?.nome ?? 'Investimentos e poupança', tipo: conta?.tipo ?? (temPrincipal ? 'poupanca' : 'principal'),
    valor: conta ? (conta.saldo_inicial_cents / 100).toFixed(2) : '', data: conta?.saldo_inicial_data ?? hoje(), notas: conta?.notas ?? '',
  });
  const [msg, setMsg] = useState('');
  async function guardar() {
    const v = Number((f.valor || '0').replace(',', '.'));
    if (!f.nome.trim() || !Number.isFinite(v)) { setMsg('Indica o nome e um valor válido.'); return; }
    const dados = { nome: f.nome.trim(), tipo: f.tipo, saldo_inicial_cents: Math.round(v * 100), saldo_inicial_data: f.data, notas: f.notas.trim() || null };
    const { error } = conta
      ? await supabase.from('prod_carteira_contas').update(dados).eq('id', conta.id)
      : await supabase.from('prod_carteira_contas').insert({ ...dados, ordem: 10 });
    if (error) setMsg(error.code === '23505' ? 'Só pode haver uma conta principal.' : 'Erro: ' + error.message); else onDone();
  }
  async function arquivar() {
    if (!conta || !await confirmar(`Arquivar a conta "${conta.nome}"? Deixa de aparecer (as transferências ficam).`)) return;
    const { error } = await supabase.from('prod_carteira_contas').update({ ativo: false }).eq('id', conta.id);
    if (error) setMsg('Erro: ' + error.message); else onDone();
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginTop: 14, padding: 14, background: '#0a1120', borderRadius: 12 }}>
      <div style={{ width: '100%', fontSize: 13, color: '#cbd5e1' }}>
        {f.tipo === 'principal'
          ? 'Conta principal: recebe as receitas e paga as despesas da carteira, a partir da data do saldo inicial.'
          : 'Investimentos / poupança: só muda com transferências (de/para a conta principal) e juros ou rendimentos.'}
      </div>
      <div style={{ width: 220 }}><label style={s.label}>Nome</label><input value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} style={s.input} /></div>
      <div style={{ width: 190 }}>
        <label style={s.label}>Tipo</label>
        <select value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value as Conta['tipo'] })} style={s.input}>
          <option value="principal">Principal (receitas e despesas)</option>
          <option value="poupanca">Investimentos / poupança</option>
        </select>
      </div>
      <div style={{ width: 140 }}><label style={s.label}>Saldo inicial (€)</label><input value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} inputMode="decimal" style={s.input} placeholder="0" /></div>
      <div style={{ width: 160 }}><label style={s.label}>A partir de</label><input type="date" value={f.data} onChange={e => setF({ ...f, data: e.target.value })} style={s.input} /></div>
      <div style={{ width: 220 }}><label style={s.label}>Notas</label><input value={f.notas} onChange={e => setF({ ...f, notas: e.target.value })} style={s.input} placeholder="ex.: CGD, depósito a prazo…" /></div>
      <button style={s.btn} onClick={guardar}>Guardar</button>
      <button style={s.btnGhost} onClick={onCancel}>Cancelar</button>
      {conta && <button style={s.btnDanger} onClick={arquivar}>Arquivar</button>}
      {msg && <p style={{ width: '100%', margin: 0, fontSize: 12, color: '#f87171' }}>{msg}</p>}
    </div>
  );
}

function FormTransferencia({ contas, onDone }: { contas: Conta[]; onDone: () => void }) {
  const principal = contas.find(c => c.tipo === 'principal');
  const poup = contas.find(c => c.tipo === 'poupanca');
  const [de, setDe] = useState(principal?.id ?? FORA);
  const [para, setPara] = useState(poup?.id ?? FORA);
  const [valor, setValor] = useState('');
  const [data, setData] = useState(hoje());
  const [descricao, setDescricao] = useState('');
  const [msg, setMsg] = useState('');
  async function guardar() {
    const v = Math.round(Number(valor.replace(',', '.')) * 100);
    if (!(v > 0)) { setMsg('Indica o valor.'); return; }
    if (de === para) { setMsg('Escolhe contas diferentes.'); return; }
    const { error } = await supabase.from('prod_carteira_transferencias').insert({
      de_conta_id: de === FORA ? null : de, para_conta_id: para === FORA ? null : para, valor_cents: v, data, descricao: descricao.trim() || null,
    });
    if (error) setMsg('Erro: ' + error.message); else onDone();
  }
  const opcoes = <>{contas.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}<option value={FORA}>Fora (juros, levantamento, reforço…)</option></>;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginTop: 14, padding: 14, background: '#0a1120', borderRadius: 12 }}>
      <div style={{ width: '100%', fontSize: 13, color: '#cbd5e1' }}>
        Passar dinheiro entre contas (ex.: principal → poupança). Para <b>juros ou rendimentos</b> escolhe “Fora” → poupança; para tirar dinheiro, conta → “Fora”.
      </div>
      <div style={{ width: 220 }}><label style={s.label}>De</label><select value={de} onChange={e => setDe(e.target.value)} style={s.input}>{opcoes}</select></div>
      <div style={{ width: 220 }}><label style={s.label}>Para</label><select value={para} onChange={e => setPara(e.target.value)} style={s.input}>{opcoes}</select></div>
      <div style={{ width: 120 }}><label style={s.label}>Valor (€)</label><input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" style={s.input} /></div>
      <div style={{ width: 160 }}><label style={s.label}>Data</label><input type="date" value={data} onChange={e => setData(e.target.value)} style={s.input} /></div>
      <div style={{ width: 220 }}><label style={s.label}>Descrição</label><input value={descricao} onChange={e => setDescricao(e.target.value)} style={s.input} placeholder="ex.: poupança de dezembro" /></div>
      <button style={s.btn} onClick={guardar}>Registar</button>
      {msg && <p style={{ width: '100%', margin: 0, fontSize: 12, color: '#f87171' }}>{msg}</p>}
    </div>
  );
}
