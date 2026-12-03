// Lê STL (binário ou texto) e 3MF no browser → peças com triângulos (mm, z para cima) e cor.
// Para a estimativa de custos sem slicer (lib/estimativaImpressao.ts).
//
// 3MF: lê todos os .model do arquivo (o do pp3d tem tudo em 3D/3dmodel.model; o Bambu Studio /
// OrcaSlicer guarda as malhas em 3D/Objects/*.model), segue os componentes (com a transformação)
// e as instâncias do <build>. Cor de cada peça: <basematerials> (pid/pindex, p.ex. os 3MF do pp3d)
// ou o filamento da peça em Metadata/model_settings.config (Bambu/Orca); sem nada, uma cor só.

// @ts-ignore — o three traz o fflate (zip) nos exemplos, sem tipos
import { unzipSync, strFromU8 } from 'three/examples/jsm/libs/fflate.module.js';
import type { PecaMalha } from '@/lib/estimativaImpressao';

const CORES_FILAMENTO = ['#3B82F6', '#F59E0B', '#10B981', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316',
  '#84CC16', '#06B6D4', '#A855F7', '#EAB308', '#22C55E', '#F43F5E', '#6366F1', '#0EA5E9'];

export type Modelo3d = { nome: string; pecas: PecaMalha[]; avisos: string[] };

export async function lerModelo3d(file: File): Promise<Modelo3d> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const nome = file.name;
  if (/\.3mf$/i.test(nome)) return ler3mf(nome, buf);
  if (/\.stl$/i.test(nome)) return { nome, pecas: [{ tri: lerStl(buf), cor: '#3B82F6' }], avisos: [] };
  throw new Error('Formato não suportado (usa .stl ou .3mf).');
}

// ── STL ──
export function lerStl(buf: Uint8Array): Float32Array {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.byteLength >= 84) {
    const n = dv.getUint32(80, true);
    if (84 + n * 50 === buf.byteLength) {
      const out = new Float32Array(n * 9);
      for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) out[i * 9 + j] = dv.getFloat32(84 + i * 50 + 12 + j * 4, true);
      return out;
    }
  }
  // texto
  const txt = new TextDecoder().decode(buf);
  const v: number[] = [];
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(txt))) v.push(+m[1], +m[2], +m[3]);
  return new Float32Array(v.length - (v.length % 9));
}

// ── 3MF ──
type M34 = number[];   // 3MF: m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32 (linha × matriz)
const ID: M34 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const lerM = (s: string | null): M34 => {
  const v = (s || '').trim().split(/\s+/).map(Number);
  return v.length === 12 && v.every(Number.isFinite) ? v : ID;
};
// a seguida de b (aplica a primeiro)
const compor = (a: M34, b: M34): M34 => {
  const r = new Array(12).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  for (let j = 0; j < 3; j++) r[9 + j] = a[9] * b[j] + a[10] * b[3 + j] + a[11] * b[6 + j] + b[9 + j];
  return r;
};

type Malha = { vert: Float32Array; tris: Uint32Array; pid?: string; pindex?: number };
type Objeto = { id: string; malha?: Malha; comps: { path: string; id: string; m: M34 }[]; pid?: string; pindex?: number };

function ler3mf(nome: string, buf: Uint8Array): Modelo3d {
  const zip = unzipSync(buf) as Record<string, Uint8Array>;
  const avisos: string[] = [];
  const modelos = Object.keys(zip).filter((k) => /\.model$/i.test(k));
  if (!modelos.length) throw new Error('3MF sem modelo 3D.');
  const dp = new DOMParser();
  const objetos = new Map<string, Objeto>();            // chave: caminho#id
  const materiais = new Map<string, string[]>();        // chave: caminho#id → cores
  const chave = (p: string, id: string) => `${p.replace(/^\//, '')}#${id}`;
  let principal = modelos.find((k) => /^3D\/3dmodel\.model$/i.test(k)) ?? modelos[0];

  for (const path of modelos) {
    const doc = dp.parseFromString(strFromU8(zip[path]), 'application/xml');
    for (const bm of Array.from(doc.getElementsByTagName('basematerials'))) {
      materiais.set(chave(path, bm.getAttribute('id') || ''), Array.from(bm.getElementsByTagName('base'))
        .map((b) => (b.getAttribute('displaycolor') || '#888888').slice(0, 7)));
    }
    for (const ob of Array.from(doc.getElementsByTagName('object'))) {
      const id = ob.getAttribute('id') || '';
      const o: Objeto = { id, comps: [], pid: ob.getAttribute('pid') ?? undefined, pindex: ob.hasAttribute('pindex') ? Number(ob.getAttribute('pindex')) : undefined };
      const mesh = ob.getElementsByTagName('mesh')[0];
      if (mesh) {
        const vs = mesh.getElementsByTagName('vertex');
        const vert = new Float32Array(vs.length * 3);
        for (let i = 0; i < vs.length; i++) {
          vert[i * 3] = Number(vs[i].getAttribute('x')); vert[i * 3 + 1] = Number(vs[i].getAttribute('y')); vert[i * 3 + 2] = Number(vs[i].getAttribute('z'));
        }
        const ts = mesh.getElementsByTagName('triangle');
        const tris = new Uint32Array(ts.length * 3);
        for (let i = 0; i < ts.length; i++) {
          tris[i * 3] = Number(ts[i].getAttribute('v1')); tris[i * 3 + 1] = Number(ts[i].getAttribute('v2')); tris[i * 3 + 2] = Number(ts[i].getAttribute('v3'));
        }
        o.malha = { vert, tris };
      }
      for (const c of Array.from(ob.getElementsByTagName('component'))) {
        const p = c.getAttribute('p:path') || c.getAttributeNS('http://schemas.microsoft.com/3dmanufacturing/production/2015/06', 'path') || path;
        o.comps.push({ path: p.replace(/^\//, ''), id: c.getAttribute('objectid') || '', m: lerM(c.getAttribute('transform')) });
      }
      objetos.set(chave(path, id), o);
    }
  }

  // Bambu/Orca: filamento de cada peça (part id = id do objeto do componente, no modelo principal)
  const extrPeca = new Map<string, number>(), extrObj = new Map<string, number>();
  const cfg = zip['Metadata/model_settings.config'];
  if (cfg) {
    const doc = dp.parseFromString(strFromU8(cfg), 'application/xml');
    for (const ob of Array.from(doc.getElementsByTagName('object'))) {
      const oid = ob.getAttribute('id') || '';
      for (const md of (Array.from(ob.childNodes).filter((n) => n.nodeType === 1) as Element[])) if (md.tagName === 'metadata' && md.getAttribute('key') === 'extruder') extrObj.set(oid, Number(md.getAttribute('value')) || 1);
      for (const part of Array.from(ob.getElementsByTagName('part'))) {
        const md = Array.from(part.getElementsByTagName('metadata')).find((m) => m.getAttribute('key') === 'extruder');
        if (md) extrPeca.set(`${oid}/${part.getAttribute('id')}`, Number(md.getAttribute('value')) || 1);
      }
    }
  }

  const pecas: PecaMalha[] = [];
  const corDe = (topo: string, sub: string, o: Objeto, pathObj: string): string => {
    if (o.pid !== undefined && o.pindex !== undefined) {
      const cores = materiais.get(chave(pathObj, o.pid)) ?? materiais.get(chave(principal, o.pid));
      if (cores?.[o.pindex]) return cores[o.pindex];
    }
    const e = extrPeca.get(`${topo}/${sub}`) ?? extrObj.get(topo);
    return e ? CORES_FILAMENTO[(e - 1) % CORES_FILAMENTO.length] : '#3B82F6';
  };
  const emitir = (o: Objeto, pathObj: string, m: M34, topo: string, sub: string, prof: number) => {
    if (prof > 8) return;
    if (o.malha) {
      const { vert, tris } = o.malha;
      const t = new Float32Array(tris.length * 3);
      for (let i = 0; i < tris.length; i++) {
        const k = tris[i] * 3, x = vert[k], y = vert[k + 1], z = vert[k + 2];
        t[i * 3] = x * m[0] + y * m[3] + z * m[6] + m[9];
        t[i * 3 + 1] = x * m[1] + y * m[4] + z * m[7] + m[10];
        t[i * 3 + 2] = x * m[2] + y * m[5] + z * m[8] + m[11];
      }
      pecas.push({ tri: t, cor: corDe(topo, sub, o, pathObj) });
    }
    for (const c of o.comps) {
      const filho = objetos.get(chave(c.path, c.id));
      if (filho) emitir(filho, c.path, compor(c.m, m), topo, prof === 0 ? c.id : sub, prof + 1);
    }
  };

  const docP = dp.parseFromString(strFromU8(zip[principal]), 'application/xml');
  const itens = Array.from(docP.getElementsByTagName('item'));
  if (!itens.length) avisos.push('O 3MF não tem objetos na placa.');
  for (const it of itens) {
    const id = it.getAttribute('objectid') || '';
    const o = objetos.get(chave(principal, id));
    if (o) emitir(o, principal, lerM(it.getAttribute('transform')), id, id, 0);
  }
  if (itens.length > 1) avisos.push(`${itens.length} objetos na placa — a estimativa é da placa inteira.`);
  return { nome, pecas, avisos };
}
