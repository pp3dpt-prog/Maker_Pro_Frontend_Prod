'use client';

// Pré-visualização do ponto cruz (porta-chaves, etiquetas, molduras) e das contas com letras (nomes e
// candeeiro) e do candeeiro modular. Usa a MESMA geometria do ficheiro final (lib/bordadoContas.js, igual ao Docker
// app/bordadoContas.js); aqui só se montam as peças e se escolhem as cores.

import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
// @ts-ignore — módulo JS partilhado com o backend
import { gerarBordadoContas, geradorBordado, trisParte } from '@/lib/bordadoContas';
// @ts-ignore — módulo JS partilhado com o backend
import { glifoDeTypeface, fonteTermo } from '@/lib/termoformagem';
// @ts-ignore — módulo JS partilhado com o backend
import { fatiasParaTriangulos } from '@/lib/vetorGeom';

export { geradorBordado };

const fontes = new Map<string, Promise<any>>();
function carregarGlifo(json: string) {
  if (!fontes.has(json)) {
    fontes.set(json, fetch(`/fonts/${json}.json`).then((r) => { if (!r.ok) throw new Error('fonte'); return r.json(); })
      .then((d) => glifoDeTypeface(d)).catch((e) => { fontes.delete(json); throw e; }));
  }
  return fontes.get(json)!;
}

const CHAVE_COR: Record<string, string> = { moldura: 'cor_moldura', grelha: 'cor_grelha', etiqueta: 'cor_moldura', relevo: 'cor_relevo', flores: 'cor_flores', folhas: 'cor_folhas', miolos: 'cor_miolos', contas: 'cor_contas', letras: 'cor_letras', base: 'cor_base', abajur: 'cor_abajur', abajur_luz: 'cor_abajur' };
const HEX = /^#[0-9a-f]{6}$/i;

function geometria(tri: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
  g.computeVertexNormals();
  return g;
}

/** Abajur com a luz acesa: por dentro claro, por fora mais escuro (senão o relevo e os recortes não se veem). */
function sombrear(g: THREE.BufferGeometry, fora: number) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), d = (x * n.getX(i) + y * n.getY(i)) / (Math.hypot(x, y) || 1);
    c.fill(fora + 2 * Math.min(1, Math.max(0, 0.35 - d)), i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export default function BordadoContasPreview({ params: agora, exemplo, luzAcesa, onInfo }: { params: Record<string, any>; exemplo: boolean; luzAcesa: boolean; onInfo: (t: string) => void }) {
  const params = useDeferredValue(agora);
  const gerador = geradorBordado(params) as string;
  const json = (fonteTermo(params.fonte) as any).json as string;
  const [glifo, setGlifo] = useState<{ json: string; g: any } | null>(null);
  useEffect(() => {
    let cancelado = false;
    carregarGlifo(json).then((g) => { if (!cancelado) setGlifo({ json, g }); }).catch(() => {});
    return () => { cancelado = true; };
  }, [json]);

  const chave = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), exemplo, glifo?.json]);
  const dados = useMemo(() => {
    const r = gerarBordadoContas(gerador, params, glifo?.g ?? null, { final: false, exemplo });
    const pecas = r.objetos.map((o: any) => ({
      id: o.id as string,
      p: o.montado.p as [number, number, number],
      r: o.montado.r as [number, number, number],
      partes: o.partes.map((pt: any) => ({ id: pt.id as string, chave: pt.chave as string | null | undefined, cor: pt.cor as string, geo: o.id === 'abajur' ? sombrear(geometria(trisParte(pt)), o.partes.length > 1 ? 0.16 : 0.42) : geometria(trisParte(pt)) })),
      exemplo: o.exemplo?.regiao?.length ? geometria(fatiasParaTriangulos([o.exemplo])) : null,
    }));
    // caixa da montagem (para a câmara)
    const cx = new THREE.Box3(), m = new THREE.Matrix4();
    for (const o of pecas) for (const pt of o.partes) {
      pt.geo.computeBoundingBox();
      m.compose(new THREE.Vector3(o.p[0], o.p[1], o.p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.r[0], o.r[1], o.r[2])), new THREE.Vector3(1, 1, 1));
      if (pt.geo.boundingBox) cx.union(pt.geo.boundingBox.clone().applyMatrix4(m));
    }
    const t = cx.getSize(new THREE.Vector3()), c = cx.getCenter(new THREE.Vector3());
    return { pecas, texto: r.info.texto as string, t, c, base: cx.min.z };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gerador, chave]);
  useEffect(() => () => { for (const o of dados.pecas) { for (const pt of o.partes) pt.geo.dispose(); o.exemplo?.dispose(); } }, [dados]);
  useEffect(() => { onInfo(dados.texto); }, [dados.texto, onInfo]);

  // câmara: ponto cruz visto de cima/frente; contas de pé
  const emPe = gerador !== 'ponto-cruz';
  const { camera, controls } = useThree() as any;
  const raio = Math.max(20, dados.t.length() / 2), alvoY = emPe ? dados.t.z / 2 - raio * 0.12 : 0, alvoZ = emPe ? 0 : raio * 0.22;
  const passo = Math.round(raio / 12);
  const temNomeLuz = dados.pecas.some((o: any) => o.partes.some((pt: any) => pt.id === 'abajur_luz'));   // nome no abajur: vê-se de frente
  useEffect(() => {
    const d = raio * (emPe ? 3 : 3.1);
    const v = emPe ? new THREE.Vector3(temNomeLuz ? 0.06 : 0.35, 0.22, 1) : new THREE.Vector3(0.12, 1, 0.55);
    camera.position.copy(v.normalize().multiplyScalar(d)); camera.position.y += alvoY; camera.position.z += alvoZ;
    camera.near = 0.5; camera.far = 4000; camera.updateProjectionMatrix();
    controls?.target?.set(0, alvoY, alvoZ); controls?.update?.();
  }, [passo, emPe, temNomeLuz, camera, controls]); // eslint-disable-line react-hooks/exhaustive-deps

  // `chave` (candeeiro modular): o parâmetro da cor; null = cor fixa (bolas com as cores clássicas)
  const cor = (id: string, chave: string | null | undefined, omissao: string) => { const v = chave === null ? null : agora[chave ?? CHAVE_COR[id] ?? '']; return HEX.test(String(v ?? '')) ? String(v) : omissao; };
  const abajur = dados.pecas.find((o: any) => o.id === 'abajur');
  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      <group position={[-dados.c.x, -dados.c.y, -dados.base]}>
        {dados.pecas.map((o: any) => (
          <group key={o.id} position={o.p} rotation={o.r}>
            {o.partes.map((pt: any) => {
              const nomeLuz = pt.id === 'abajur_luz', brilha = (pt.id === 'abajur' || nomeLuz) && luzAcesa;
              return (
                <mesh key={pt.id} geometry={pt.geo}>
                  <meshStandardMaterial key={brilha ? 'acesa' : 'apagada'} vertexColors={brilha} color={cor(pt.id, pt.chave, pt.cor)} metalness={0.05} roughness={0.55} emissive={brilha ? (nomeLuz ? '#ffd48a' : '#ff9a3c') : '#000000'} emissiveIntensity={brilha ? (nomeLuz ? 1.1 : temNomeLuz ? 0.12 : 0.22) : 0} />
                </mesh>
              );
            })}
            {o.exemplo && (
              <mesh geometry={o.exemplo} userData={{ semEstimativa: true }}>
                <meshStandardMaterial color="#C81E4A" roughness={0.9} />
              </mesh>
            )}
          </group>
        ))}
        {abajur && luzAcesa && <pointLight position={[0, 0, abajur.p[2] + 70]} color="#ffc27a" intensity={9000} distance={0} decay={2} />}
      </group>
    </group>
  );
}
