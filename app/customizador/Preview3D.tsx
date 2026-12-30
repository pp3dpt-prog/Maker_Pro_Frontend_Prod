'use client';

import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, Environment } from '@react-three/drei';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { STLLoader, FontLoader, TextGeometry, toCreasedNormals } from 'three-stdlib';
import type { Font } from 'three-stdlib';
import ClipperLib from 'clipper-lib';
import { construirEtiqueta, libertarEtiqueta, isEtiquetaMochila, aplicarCoresEtiqueta, coresDeParams } from '@/lib/etiquetaMochila';
import { formaPetTag, corpoPetTag, rebordoPetTag, arosBarril, ALTURA_PET_TAG } from '@/lib/petTagForma';
import { coresPetTag } from '@/lib/coresMulticor';
import { construirCaixaPcb, libertarCaixaPcb, isCaixaPcb } from '@/lib/caixaPcb';
import { construirBaseCopos, isBaseCopos, logoParaRegiao } from '@/lib/baseCopos';
import { construirSuporte, isSuporteBases } from '@/lib/suporteBases';
import { construirSuporteTelemovel, construirParafusosTelemovel, isSuporteTelemovel, isSuporteTelemovelPersonalizado, conteudoZona, imagemZona, larguraImagemZona, regiaoTexto, construirEmbutidos, type Zona } from '@/lib/suporteTelemovel';
import { isSuporteEncaixe, construirSuporteEncaixe } from '@/lib/suporteEncaixe';
import { modeloSuporteExtra, construirSuporteExtra, conteudoZonaExtra, imagemZonaExtra, larguraImagemZonaExtra, regiaoTextoExtra, construirEmbutidosExtra, numCoresImagem, ZONAS as ZONAS_SUPORTE_EXTRA } from '@/lib/suportesTelemovelExtra';
// @ts-ignore — módulo JS partilhado com o backend (lib/imagemCores.js): uma região por cor da imagem
import { regioesCores } from '@/lib/imagemCores';
import { construirNomeFlexivel, isNomeFlexivel, libertarGrupo } from '@/lib/nomeFlexivel';
import { construirDecoracao, isDecoracao, modeloDecoracao, COR_DECORACAO } from '@/lib/decoracao';
import { construirArvoreNatal, isArvoreNatal } from '@/lib/arvoresNatal';
import { construirEnfeite, isEnfeiteNatal, temNome, coresEnfeite } from '@/lib/enfeitesNatal';
import { planificacao, dobrar, medidasCaixa, isCaixaDobravel } from '@/lib/caixaDobravel';
import { construirNatalDeco, isNatalDeco, modeloNatalDeco, NATAL_COM_TEXTO } from '@/lib/natalDeco';
import { construirPortaChaves, construirEnchimentosPC, isPortaChavesSuporte, ZONAS_PC, usaTexto, imagemZona as imagemZonaPC, larguraImagemZona as larguraImagemZonaPC, numCoresZona } from '@/lib/portaChavesSuporte';
import { construirMarcadorExtra, construirMarcadorFoto, modeloMarcadorExtra, temNomesMarcadorExtra, FONTE_OMISSAO, COR_OMISSAO, PALETA_CORES_IMAGEM, imagemCorpoFoto, larguraImagemFoto, numCoresCorpoFoto } from '@/lib/marcadoresCopoExtra';
import { construirMarcadores, isMarcadoresCopo, nomesMarcadores, imagemEnfeite, numCoresEnfeite } from '@/lib/marcadoresCopo';
import { modeloPortaChavesExtra, construirImagemTexto, construirCamisola, construirFrenteVerso, imagemPCIT, imagemVersoFV, larguraImagemPCIT, numCoresPCIT, numCoresVersoFV, temTextoPCIT, temTextoFV, temTextoCamisola, type ImagemPCIT } from '@/lib/portaChavesExtra';
import { construirAmbientador, isAmbientadorCarro, CORES_AMBIENTADOR, ROT as ROT_AMBIENTADOR, REG_FECHO } from '@/lib/ambientadorCarro';
import { gerarRodas, isRodaDentada, COR_RODA } from '@/lib/rodasDentadas';
import { construirSuporteComando, isSuporteComando, CORES_COMANDO } from '@/lib/suporteComando';
import { construirEmpilhavel, medidasEmpilhavel, isCaixaEmpilhavel, CORES_EMPILHAVEL } from '@/lib/caixaEmpilhavel';
import IluminariaPreview, { geradorIluminaria } from './IluminariaPreview';
import BordadoContasPreview, { geradorBordado } from './BordadoContasPreview';
import { EstimadorCena, CartaoEstimativa, type DadosEstimativa } from './EstimativaCusto';

type Preview3DProps = {
  params: Record<string, any>;
  stlFilePath?: string | null;
  coresPatamares?: string[];
  pecasCaixaLuz?: string[]; // que peças mostrar em conjunto (corpo/tampa/nome) — só letra-caixa-luz
  estimativaCusto?: { nome?: string } | null; // makers/admin: cartão com gramas, tempo, custo e PVP (EstimativaCusto.tsx)
};

const FONT_MAP: Record<string, string> = {
  'Aladin':              '/fonts/Aladin.json',
  'Amarante':            '/fonts/Amarante.json',
  'Benne':               '/fonts/Benne.json',
  'Baloo 2':             '/fonts/Baloo2.json',
  'Anton':               '/fonts/Anton.json',
  'Chewy':               '/fonts/Chewy.json',
  'Gloria Hallelujah':   '/fonts/Gloria_Hallelujah.json',
  'Lobster':             '/fonts/Lobster.json',
  'Luckiest Guy':        '/fonts/Luckiest_Guy.json',
  'Oswald':              '/fonts/Oswald_Bold.json',
  'Pacifico':            '/fonts/Pacifico.json',
  'Press Start 2P':      '/fonts/Press_Start_2P.json',
  'Racing Sans One':     '/fonts/Racing_Sans_One.json',
  'Sigmar One':          '/fonts/Sigmar_One.json',
  'Open Sans':           '/fonts/Open_Sans.json',
};

// Letras Decorativas — fontes "de sistema" do backend (Liberation/Ubuntu/DejaVu/URW
// Chancery) aproximadas com as mais próximas do Google Fonts (preview, não afeta o
// STL final) + as fontes decorativas do FONT_MAP (as mesmas do porta-chaves — essas
// já estão instaladas no backend Docker e usadas tal e qual, sem aproximação).
const LETRA_FONT_MAP: Record<string, string> = {
  ...FONT_MAP,
  'Moderno':      '/fonts/Letra_Moderno.json',
  'Clássico':     '/fonts/Letra_Classico.json',
  'Arredondado':  '/fonts/Letra_Arredondado.json',
};
const NOME_FONT_MAP: Record<string, string> = {
  ...FONT_MAP,
  'Cursiva Elegante':  '/fonts/Nome_CursivaElegante.json',
  'Itálico Clássico':  '/fonts/Nome_ItalicoClassico.json',
  'Itálico Moderno':   '/fonts/Nome_ItalicoModerno.json',
};

// Etiqueta de mochila: as fontes do porta-chaves + Open Sans (a fonte por defeito,
// instalada no backend como OpenSans-Regular.ttf).
const ETIQUETA_FONT_MAP: Record<string, string> = {
  ...FONT_MAP,
  'Open Sans': '/fonts/Open_Sans.json',
};

// Cache das fontes já carregadas: trocar de fonte volta a ser instantâneo.
const fontCache = new Map<string, Promise<Font>>();
function carregarFont(path: string): Promise<Font> {
  let p = fontCache.get(path);
  if (!p) {
    p = new Promise<Font>((resolve, reject) => new FontLoader().load(path, resolve, undefined, reject));
    p.catch(() => fontCache.delete(path)); // falhou: permite tentar de novo
    fontCache.set(path, p);
  }
  return p;
}

// ── Pet Tag: carrega STL em branco e sobrepõe texto em tempo real ──
function PetTagModel({
  stlFilePath,
  params,
  showText,
}: {
  stlFilePath: string;
  params: Record<string, any>;
  showText: boolean;
}) {
  const [bodyMesh,  setBodyMesh]  = useState<THREE.Mesh | null>(null);
  const [frontText, setFrontText] = useState<THREE.Mesh | null>(null);
  const [backText,  setBackText]  = useState<THREE.Mesh | null>(null);
  const [stlHeight, setStlHeight] = useState(3);
  const [stlOffsetY, setStlOffsetY] = useState(0); // offset Y do centro geométrico

  // Formas conhecidas (redonda, coração, osso, hexágono): a chapa é desenhada com as
  // MESMAS medidas do scad_template (lib/petTagForma.ts) — os STL em branco antigos
  // não coincidiam com o ficheiro final. Outras formas continuam a usar o STL.
  const forma = formaPetTag(stlFilePath);
  const rebordoOn = params.rebordo === true || params.rebordo === 1 || params.rebordo === '1';
  const rebordoLarg = Number(params.rebordo_largura ?? 1.2);
  const rebordoAlt = Number(params.rebordo_altura ?? 1);
  const rebordoEstilo = typeof params.rebordo_estilo === 'string' ? params.rebordo_estilo : undefined;
  const deitado = params.orientacao === 'Deitado';   // barril de pé ou deitado (tag-barril)
  // aros do barril (tag-barril): em relevo, da cor do rebordo — vão na mesma malha
  const arosOn = forma === 'barril' && !(params.aros === false || params.aros === 0 || params.aros === '0');
  const rebordoMesh = useMemo(() => {
    if (!forma || (!rebordoOn && !arosOn)) return null;
    const { centro } = corpoPetTag(forma, deitado);
    const geo = new THREE.BufferGeometry();
    const tri = [...(rebordoOn ? rebordoPetTag(forma, rebordoLarg, rebordoAlt, rebordoEstilo, deitado) : []), ...(arosOn ? arosBarril(deitado, rebordoAlt) : [])];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
    geo.translate(-centro[0], -centro[1], 0);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#93c5fd', metalness: 0.1, roughness: 0.4 }));
  }, [forma, rebordoOn, arosOn, rebordoLarg, rebordoAlt, rebordoEstilo, deitado]);
  useEffect(() => () => { rebordoMesh?.geometry.dispose(); }, [rebordoMesh]);

  // Cores das peças (cor_base / cor_texto / cor_borda): só muda os materiais, sem
  // regenerar geometria nem recarregar a fonte. O telefone do verso é escavado na
  // medalha, por isso mantém o tom escuro para se ler na pré-visualização.
  const cores = coresPetTag(params);
  useEffect(() => {
    const pintar = (m: THREE.Mesh | null, cor: string) =>
      (m?.material as THREE.MeshStandardMaterial | undefined)?.color.set(cor);
    pintar(bodyMesh, cores.base);
    pintar(frontText, cores.texto);
    pintar(rebordoMesh, cores.borda);
  }, [bodyMesh, frontText, rebordoMesh, cores.base, cores.texto, cores.borda]);

  // Carregar a chapa (forma conhecida) ou o STL em branco
  useEffect(() => {
    if (forma) {
      const { tri, centro } = corpoPetTag(forma, deitado);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
      geometry.translate(-centro[0], -centro[1], 0);
      geometry.computeVertexNormals();
      setStlOffsetY(centro[1]);
      setStlHeight(ALTURA_PET_TAG);
      setBodyMesh(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#93c5fd', metalness: 0.1, roughness: 0.4 })));
      return;
    }
    const loader = new STLLoader();
    loader.load(stlFilePath, (geometry: THREE.BufferGeometry) => {
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();

      const box = geometry.boundingBox!;
      const center = new THREE.Vector3();
      box.getCenter(center);

      // Guardar offset Y antes de centrar
      // Este valor é a diferença entre a origem OpenSCAD e o centro geométrico
      setStlOffsetY(center.y);
      setStlHeight(box.max.z - box.min.z);

      // Centrar em X e Y, ancorar em Z=0
      geometry.translate(-center.x, -center.y, -box.min.z);

      setBodyMesh(new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
          color: '#93c5fd',
          metalness: 0.1,
          roughness: 0.4,
        })
      ));
    });
  }, [stlFilePath, forma, deitado]);

  // Regenerar texto sempre que params mudam
  useEffect(() => {
    if (!showText) {
      setFrontText(null);
      setBackText(null);
      return;
    }

    // Limpar texto anterior enquanto carrega nova fonte
    setFrontText(null);
    setBackText(null);

    let cancelled = false;

    const nomePet   = String(params.nome_pet  ?? '');
    const telefone  = String(params.telefone  ?? '');
    const fonteName = String(params.fonte     ?? 'Aladin');
    const fontSize  = Number(params.fontSize  ?? 7);
    const fontSizeN = Number(params.fontSizeN ?? 6);
    const xPos      = Number(params.xPos  ?? 0);
    const yPos      = Number(params.yPos  ?? 0);
    const xPosN     = Number(params.xPosN ?? 0);
    const yPosN     = Number(params.yPosN ?? 0);

    const fontPath = FONT_MAP[fonteName] ?? FONT_MAP['Aladin'];
    const fontLoader = new FontLoader();

    fontLoader.load(
      fontPath,
      (font) => {
        if (cancelled) return;

        // Texto frente (nome)
        if (nomePet) {
          const geomFront = new TextGeometry(nomePet, {
            font,
            size: fontSize,
            height: 0.8,
            curveSegments: 8,
          });
          geomFront.computeBoundingBox();
          const fb = geomFront.boundingBox!;
          const fw = fb.max.x - fb.min.x;
          const fh = fb.max.y - fb.min.y;

          // Compensar offset Y do STL para que yPos=0 corresponda
          // ao mesmo ponto que no OpenSCAD
          geomFront.translate(
            -fw / 2 + xPos,
            -fh / 2 + yPos - stlOffsetY,
            0
          );

          setFrontText(new THREE.Mesh(
            geomFront,
            new THREE.MeshStandardMaterial({
              color: '#1e3a5f',
              metalness: 0.2,
              roughness: 0.3,
            })
          ));
        } else {
          setFrontText(null);
        }

        // Texto verso (telefone)
        if (telefone) {
          const geomBack = new TextGeometry(telefone, {
            font,
            size: fontSizeN,
            height: 0.8,
            curveSegments: 8,
          });
          geomBack.computeBoundingBox();
          const bb = geomBack.boundingBox!;
          const bw = bb.max.x - bb.min.x;
          const bh = bb.max.y - bb.min.y;

          geomBack.translate(
            -bw / 2 + xPosN,
            -bh / 2 + yPosN - stlOffsetY,
            0
          );

          setBackText(new THREE.Mesh(
            geomBack,
            new THREE.MeshStandardMaterial({
              color: '#1e3a5f',
              metalness: 0.2,
              roughness: 0.3,
            })
          ));
        } else {
          setBackText(null);
        }
      },
      undefined,
      (err) => {
        console.error('Erro ao carregar fonte:', fontPath, err);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [
    showText,
    stlOffsetY, // ← importante: regenerar texto quando o offset mudar
    params.nome_pet,
    params.telefone,
    params.fonte,
    params.fontSize,
    params.fontSizeN,
    params.xPos,
    params.yPos,
    params.xPosN,
    params.yPosN,
  ]);

  if (!bodyMesh) return null;

  return (
    <group>
      {/* Corpo em branco */}
      <primitive object={bodyMesh} />

      {/* Rebordo opcional à volta da frente */}
      {rebordoMesh && <primitive object={rebordoMesh} />}

      {/* Texto frente — acima da superfície */}
      {showText && frontText && (
        <primitive object={frontText} position={[0, 0, stlHeight]} />
      )}

      {/* Texto verso — espelhado, abaixo de Z=0 */}
      {showText && backText && (
        <primitive
          object={backText}
          position={[0, 0, -0.8]}
          rotation={[0, Math.PI, 0]}
        />
      )}
    </group>
  );
}

// Aplica twist por vértice — simula linear_extrude(twist=...) do OpenSCAD
function applyTwist(geom: THREE.BufferGeometry, twistDeg: number) {
  if (twistDeg === 0) return;
  geom.computeBoundingBox();
  const bb = geom.boundingBox!;
  const zRange = bb.max.z - bb.min.z;
  if (zRange === 0) return;
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z   = pos.getZ(i);
    const t   = (z - bb.min.z) / zRange;          // 0 na base, 1 no topo
    const ang = THREE.MathUtils.degToRad(twistDeg * t);
    const x   = pos.getX(i);
    const y   = pos.getY(i);
    pos.setX(i, x * Math.cos(ang) - y * Math.sin(ang));
    pos.setY(i, x * Math.sin(ang) + y * Math.cos(ang));
  }
  pos.needsUpdate = true;
}

// Recalcula normais respeitando cantos vivos (>creaseAngleDeg), evita picos/sombras
// artificiais nos limites entre face frontal e laterais das letras extrudidas.
// Devolve uma NOVA geometria — o chamador deve usar o valor retornado.
function withCreasedNormals(
  geom: THREE.BufferGeometry,
  creaseAngleDeg = 30
): THREE.BufferGeometry {
  const nonIndexed = geom.index ? geom.toNonIndexed() : geom;
  const creased = toCreasedNormals(
    nonIndexed,
    THREE.MathUtils.degToRad(creaseAngleDeg)
  ) as THREE.BufferGeometry;
  creased.computeBoundingBox();
  creased.computeBoundingSphere();
  return creased;
}

// ── NameKey: portachaves com letras individuais em 3D ──
function NameKeyPreview({ params }: { params: Record<string, any> }) {
  const [group, setGroup] = useState<THREE.Group | null>(null);

  const fontPath = FONT_MAP[String(params.Font_name || '')] ?? FONT_MAP['Aladin'];

  const depsKey = JSON.stringify({
    t: params.Text, fn: params.Font_name, c: params.center, tw: params.twist,
    lx: params.Loop_x_position, ly: params.Loop_y_position, lc: params.Loop_character,
    ...Object.fromEntries(
      Array.from({ length: 13 }, (_, i) => [
        [`letter_${i+1}_space`, params[`letter_${i+1}_space`]],
        [`letter_${i+1}_height`, params[`letter_${i+1}_height`]],
      ]).flat()
    )
  });

  useEffect(() => {
    let cancelled = false;
    const text     = String(params.Text || 'KEY').slice(0, 13);
    const center   = Number(params.center  ?? 30);
    const twist    = Number(params.twist   ?? -5);
    const loopX    = Number(params.Loop_x_position ?? 10);
    const loopY    = Number(params.Loop_y_position  ?? 0);
    const loopChar = String(params.Loop_character || 'o');

    const defSpaces = [0, 10, 8, 9, 9, 8.6, 14, 9.5, 9.7, 9.6, 9.6, 9.4, 9.5, 20];
    const getSpace  = (i: number) => Number(params[`letter_${i}_space`]  ?? defSpaces[i] ?? 9);
    const getHeight = (i: number) => Number(params[`letter_${i}_height`] ?? 3);

    new FontLoader().load(fontPath, (font) => {
      if (cancelled) return;
      const grp = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: '#93c5fd', metalness: 0.1, roughness: 0.4 });

      // Argola
      const loopGeom = new TextGeometry(loopChar, { font, size: 20, height: 3, curveSegments: 32 });
      loopGeom.rotateZ(-Math.PI / 2);
      const loopMesh = new THREE.Mesh(loopGeom, new THREE.MeshStandardMaterial({ color: '#60a5fa', metalness: 0.2, roughness: 0.3 }));
      loopMesh.position.set(-center - loopX, loopY, 0);
      grp.add(loopMesh);

      // Letras com twist
      for (let i = 0; i < text.length; i++) {
        const h    = getHeight(i + 1);
        const xPos = getSpace(i) * i - center;
        const geom = new TextGeometry(text[i], { font, size: 25, height: h, curveSegments: 32 });
        geom.computeBoundingBox();
        const bb = geom.boundingBox!;
        geom.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, 0);
        applyTwist(geom, twist);
        const finalGeom = withCreasedNormals(geom, 30);
        const mesh = new THREE.Mesh(finalGeom, mat);
        mesh.position.set(xPos, 0, 0);
        grp.add(mesh);
      }

      setGroup(grp);
    });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey, fontPath]);

  if (!group) return null;
  return <primitive object={group} />;
}

// ── Etiqueta para mochila: placa + aba + nome em relevo + verso escavado ──
// Geometria e ajuste do texto em lib/etiquetaMochila.ts (espelha o scad_template do
// backend). Reage à fonte e ao tamanho da letra em tempo real, sem ir ao servidor.
function EtiquetaMochilaPreview({ params }: { params: Record<string, any> }) {
  const fonteNome = String(params.fonte || 'Open Sans');
  const fontPath  = ETIQUETA_FONT_MAP[fonteNome] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);

  useEffect(() => {
    let cancelled = false;
    carregarFont(fontPath).then((f) => { if (!cancelled) setFont(f); }).catch(() => {});
    return () => { cancelled = true; };
  }, [fontPath]);

  const nome = String(params.nome ?? '');
  const linha2 = String(params.linha2 ?? '');
  const verso = String(params.verso ?? params.texto2 ?? ''); // texto2: schema antigo
  const fontSize = Number(params.fontSize) > 0 ? Number(params.fontSize) : 9;
  const forma = String(params.forma ?? 'Retangular');
  const largura_pct = params.largura_pct ?? 100;
  const altura_pct = params.altura_pct ?? 100;

  // Cores fora das dependências da geometria: mudar a cor só actualiza os materiais.
  const cores = coresDeParams(params);
  const coresRef = useRef(cores);
  coresRef.current = cores;

  const grupo = useMemo(() => {
    if (!font) return null;
    const g = construirEtiqueta({ nome, linha2, verso, fontSize, forma, largura_pct, altura_pct }, font, coresRef.current);
    centerGroupXY(g);
    return g;
  }, [font, nome, linha2, verso, fontSize, forma, largura_pct, altura_pct]);

  useEffect(() => {
    if (grupo) aplicarCoresEtiqueta(grupo, cores);
  }, [grupo, cores.placa, cores.borda, cores.texto]); // eslint-disable-line react-hooks/exhaustive-deps

  // liberta a geometria anterior quando a etiqueta é reconstruída
  useEffect(() => () => { if (grupo) libertarEtiqueta(grupo); }, [grupo]);

  if (!grupo) return null;
  return <primitive object={grupo} />;
}

// Malha a partir de triângulos soltos (mm); devolve null se não houver triângulos.
function malhaDeTriangulos(tri: number[], cor: string): THREE.Mesh | null {
  if (!tri.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: cor, metalness: 0.1, roughness: 0.45 }));
}
const corDe = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);

// ── Base para copos: base + padrão/rebordo + logótipo — ver lib/baseCopos.ts ──
// O logótipo (só com AMS) vem do vetorizador do backend (/api/vetorizar), uma vez por imagem.
function BaseCoposPreview({ params }: { params: Record<string, any> }) {
  const semAms = /^sem/i.test(String(params.impressao ?? '').trim());
  const logoPath = !semAms && typeof params.logo === 'string' && params.logo.startsWith('uploads/') ? params.logo : '';
  const [vetor, setVetor] = useState<any>(null);
  useEffect(() => {
    if (!logoPath) { setVetor(null); return; }
    let cancelado = false;
    (async () => {
      try {
        const r = await fetch('/api/auth/refresh', { method: 'POST' });
        const { access_token } = r.ok ? await r.json() : {};
        if (!access_token) return;
        const res = await fetch('/api/vetorizar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access_token}` },
          body: JSON.stringify({ image_path: logoPath, num_cores: 1, remover_fundo: 1, tolerancia: 40, buracos_fundo: 1 }),
        });
        const json = await res.json().catch(() => ({}));
        if (!cancelado && res.ok) setVetor(json.vetor);
      } catch { /* sem logótipo na pré-visualização */ }
    })();
    return () => { cancelado = true; };
  }, [logoPath]);

  const geomKey = JSON.stringify([params.forma, params.largura, params.espessura, params.padrao, params.tamanho_padrao, params.linha, params.relevo, params.rebordo, params.rebordo_largura, params.logo_largura, logoPath, !!vetor]);
  const grupo = useMemo(() => {
    const regiaoLogo = logoPath && vetor ? logoParaRegiao(vetor, Number(params.logo_largura) || 45) : [];
    const partes = construirBaseCopos(params, regiaoLogo);
    const g = new THREE.Group();
    const add = (tri: number[], nome: string) => { const m = malhaDeTriangulos(tri, '#ffffff'); if (m) { m.userData.parte = nome; g.add(m); } };
    add(partes.base, 'base'); add(partes.padrao, 'padrao'); add(partes.logo, 'logo');
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);

  // cores: só os materiais, sem recalcular a geometria
  const cores = { base: corDe(params.cor_base, '#FFFFFF'), padrao: corDe(params.cor_padrao, '#1E3A8A'), logo: corDe(params.cor_logo, '#DC2626') };
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const parte = m.userData?.parte as keyof typeof cores | undefined; if (parte) (m.material as THREE.MeshStandardMaterial).color.set(cores[parte]); });
  }, [grupo, cores.base, cores.padrao, cores.logo]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Suporte para bases de copos — ver lib/suporteBases.ts ──
function SuporteBasesPreview({ params }: { params: Record<string, any> }) {
  const geomKey = JSON.stringify([params.forma, params.largura, params.num_bases, params.altura_base, params.folga, params.parede, params.fundo, params.textura, params.tamanho_textura, params.profundidade, params.entalhe, params.degrau]);
  const malha = useMemo(() => malhaDeTriangulos(construirSuporte(params), '#F59E0B'), [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { malha?.geometry.dispose(); (malha?.material as THREE.Material | undefined)?.dispose(); }, [malha]);
  return malha ? <primitive object={malha} /> : null;
}

// ── Suporte de telemóvel para debaixo do monitor — ver lib/suporteTelemovel.ts ──
// Na posição de uso: o perfil do .scad (que sai deitado para imprimir) roda 90° em Z — base por baixo
// da moldura do ecrã, lábio à frente (+x), abas e parafusos atrás, rampa a descer até ao gancho.
// O personalizado (suporte = "telemovel_personalizado") junta o texto/imagem à face na rampa e/ou
// no lábio, com as cores das partes do 3MF; as imagens vêm do vetorizador (/api/vetorizar).
type OpcoesFundo = { remover_fundo: number; tolerancia: number; suavizar: number };
const FUNDO_OMISSAO: OpcoesFundo = { remover_fundo: 1, tolerancia: 40, suavizar: 0 };
async function vetorizarImagem(caminho: string, numCores = 1, fundo: OpcoesFundo = FUNDO_OMISSAO): Promise<any> {
  const r = await fetch('/api/auth/refresh', { method: 'POST' });
  const { access_token } = r.ok ? await r.json() : {};
  if (!access_token) return null;
  const res = await fetch('/api/vetorizar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access_token}` },
    body: JSON.stringify({ image_path: caminho, num_cores: numCores, ...fundo, buracos_fundo: 1 }),
  });
  const json = await res.json().catch(() => ({}));
  return res.ok ? json.vetor : null;
}
// Imagem a cores (cores_imagem_<zona> = "Cores da imagem"): chave do vetor = caminho|nº de cores;
// cada cor é uma malha à parte (parte "<zona>_c<i>") com a cor escolhida (cor_<zona>_<i>) ou a
// detetada na imagem (userData.hex) — as mesmas regiões do ficheiro final (lib/imagemCores.js).
// Opções de fundo/limpeza (porta-chaves de imagem e texto): as mesmas de lib/logo.js no servidor
// (remover_fundo_param / tolerancia_param / suavizar_param), para a pré-visualização bater certo.
const chaveVetor = (caminho: string, n: number, f: OpcoesFundo = FUNDO_OMISSAO) =>
  (caminho ? `${caminho}|${Math.max(1, n)}${f === FUNDO_OMISSAO ? '' : `|${f.remover_fundo}|${f.tolerancia}|${f.suavizar}`}` : '');
const fundoDeParams = (p: Record<string, any>): OpcoesFundo => ({
  remover_fundo: /^n/i.test(String(p.remover_fundo ?? 'Sim')) ? 0 : /todo/i.test(String(p.remover_fundo)) ? 2 : 1,
  tolerancia: Math.max(5, Math.min(150, Number(p.tolerancia_fundo) || 40)),
  suavizar: Math.max(0, Math.min(3, Math.round(Number(p.limpar_manchas) || 0))),
});
function useVetores(chaves: string[]) {
  const [vetores, setVetores] = useState<Record<string, any>>({});
  useEffect(() => {
    for (const k of chaves) {
      if (!k || vetores[k] !== undefined) continue;
      setVetores((v) => ({ ...v, [k]: null }));
      // chave: caminho|nº de cores[|remover|tolerância|suavizar]
      const partes = k.split('|');
      const fundo = partes.length >= 5
        ? { remover_fundo: Number(partes[partes.length - 3]), tolerancia: Number(partes[partes.length - 2]), suavizar: Number(partes[partes.length - 1]) }
        : FUNDO_OMISSAO;
      const n = Number(partes[partes.length >= 5 ? partes.length - 4 : partes.length - 1]);
      const c = partes.slice(0, partes.length >= 5 ? partes.length - 4 : partes.length - 1).join('|');
      vetorizarImagem(c, n, fundo).then((vet) => { if (vet) setVetores((v) => ({ ...v, [k]: vet })); }).catch(() => {});
    }
  }, [chaves.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  return vetores;
}
const corParte = (params: Record<string, any>, m: THREE.Mesh, cores: Record<string, string>): string | undefined => {
  const parte = m.userData?.parte as string | undefined;
  if (!parte) return undefined;
  if (m.userData.corParam) return corDe(params[m.userData.corParam], m.userData.hex || '#FFFFFF');
  return cores[parte];
};
const chaveCores = (params: Record<string, any>) => JSON.stringify(Object.entries(params).filter(([k]) => k.startsWith('cor_')));
function SuporteTelemovelPreview({ params }: { params: Record<string, any> }) {
  const perso = isSuporteTelemovelPersonalizado(params);
  const zonas: Zona[] = ['rampa', 'labio'];
  const comTexto = perso && zonas.some((z) => conteudoZona(params, z) === 'Texto');
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Open Sans')] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);

  // imagens: uma vectorização por caminho (fica em cache enquanto o componente vive)
  const chaves = zonas.map((z) => (perso && conteudoZona(params, z) === 'Imagem' ? chaveVetor(imagemZona(params, z), numCoresImagem(params, z)) : ''));
  const vetores = useVetores(chaves);

  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath, chaves.map((k) => !!vetores[k])]);
  const grupo = useMemo(() => {
    const peca = new THREE.Group();
    const add = (tri: number[], cor: string, parte: string) => { const m = malhaDeTriangulos(tri, cor); if (m) { m.userData.parte = parte; peca.add(m); } };
    add(construirSuporteTelemovel(params), '#F97316', 'suporte');
    // os parafusos vão num ficheiro à parte (parafusos.stl), mas mostram-se montados
    if (perso || String(params.peca ?? 'Tudo') !== 'Suporte') add(construirParafusosTelemovel(params), '#4ADE80', 'parafusos');
    if (perso) {
      const regioes: Partial<Record<Zona, any[]>> = {};
      zonas.forEach((z, k) => {
        const tipo = conteudoZona(params, z), vet = vetores[chaves[k]];
        if (tipo === 'Texto' && fontPronta) regioes[z] = regiaoTexto(fontPronta, params, z);
        if (tipo === 'Imagem' && vet) {
          if (!numCoresImagem(params, z)) regioes[z] = logoParaRegiao(vet, larguraImagemZona(params, z));
          else regioesCores(vet, larguraImagemZona(params, z)).cores.slice(0, 6).forEach((c: any, i: number) => {
            const m = malhaDeTriangulos(construirEmbutidos(params, { [z]: c.regiao })[z], c.hex);
            if (m) { Object.assign(m.userData, { parte: `${z}_c${i + 1}`, corParam: `cor_${z}_${i + 1}`, hex: c.hex }); peca.add(m); }
          });
        }
      });
      const emb = construirEmbutidos(params, regioes);
      add(emb.rampa, '#FFFFFF', 'rampa');
      add(emb.labio, '#FFFFFF', 'labio');
    }
    peca.rotation.z = Math.PI / 2;
    const g = new THREE.Group();
    g.add(peca);
    const caixa = new THREE.Box3().setFromObject(g);
    peca.position.set(-(caixa.min.x + caixa.max.x) / 2, -caixa.min.y, -(caixa.min.z + caixa.max.z) / 2);
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);

  // cores (só no personalizado): só os materiais, sem recalcular a geometria
  const cores: Record<string, string> = perso
    ? { suporte: corDe(params.cor_suporte, '#111111'), parafusos: corDe(params.cor_suporte, '#111111'), rampa: corDe(params.cor_rampa, '#FFFFFF'), labio: corDe(params.cor_labio, '#FFFFFF') }
    : {};
  useEffect(() => {
    if (!perso) return;
    grupo.traverse((o) => { const m = o as THREE.Mesh; const c = corParte(params, m, cores); if (c) (m.material as THREE.MeshStandardMaterial).color.set(c); });
  }, [grupo, perso, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Suporte de telemóvel de secretária em duas peças (suporte = "telemovel_encaixe") — ver lib/suporteEncaixe.ts ──
// Montado: as costas encaixadas na ranhura da base. Coordenadas do .scad (y para cima, frente em
// x = 0); roda-se 90° em Y para a frente ficar virada para a câmara, como o SuporteExtraPreview.
function SuporteEncaixePreview({ params }: { params: Record<string, any> }) {
  const geomKey = JSON.stringify(Object.entries(params).filter(([k]) => !k.startsWith('cor_')));
  const grupo = useMemo(() => {
    const peca = new THREE.Group();
    const { base, costas } = construirSuporteEncaixe(params);
    const add = (tri: number[], cor: string, parte: string) => { const m = malhaDeTriangulos(tri, cor); if (m) { m.userData.parte = parte; peca.add(m); } };
    add(base, '#8A5A3B', 'base');
    add(costas, '#B07A52', 'costas');
    peca.rotation.y = Math.PI / 2;
    const g = new THREE.Group();
    g.add(peca);
    const caixa = new THREE.Box3().setFromObject(g);
    peca.position.set(-(caixa.min.x + caixa.max.x) / 2, -caixa.min.y, -(caixa.min.z + caixa.max.z) / 2);
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  const cores: Record<string, string> = { base: corDe(params.cor_base, '#8A5A3B'), costas: corDe(params.cor_costas, '#B07A52') };
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const c = m.userData?.parte && cores[m.userData.parte]; if (c) (m.material as THREE.MeshStandardMaterial).color.set(c); });
  }, [grupo, cores.base, cores.costas]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Suportes de telemóvel personalizados: secretária, dock vertical e desmontável de bolso ──
// Ver lib/suportesTelemovelExtra.ts. Coordenadas do .scad (y para cima, frente em x = 0); roda-se
// 90° em Y para a frente ficar virada para a câmara. Duas zonas de texto/imagem por modelo, com
// as cores das partes do 3MF; as imagens vêm do vetorizador (/api/vetorizar).
function SuporteExtraPreview({ params }: { params: Record<string, any> }) {
  const modelo = modeloSuporteExtra(params)!;
  const zonas = ZONAS_SUPORTE_EXTRA[modelo];
  const comTexto = zonas.some((z) => conteudoZonaExtra(params, z) === 'Texto');
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Open Sans')] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);

  const chaves = zonas.map((z) => (conteudoZonaExtra(params, z) === 'Imagem' ? chaveVetor(imagemZonaExtra(params, z), numCoresImagem(params, z)) : ''));
  const vetores = useVetores(chaves);

  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath, chaves.map((k) => !!vetores[k])]);
  const grupo = useMemo(() => {
    const peca = new THREE.Group();
    const add = (tri: number[], cor: string, parte: string) => { const m = malhaDeTriangulos(tri, cor); if (m) { m.userData.parte = parte; peca.add(m); } };
    const geo = construirSuporteExtra(params);
    if (geo) {
      add(geo.corpo, '#111111', 'suporte');
      const regioes: Record<string, any[]> = {};
      zonas.forEach((z, k) => {
        const tipo = conteudoZonaExtra(params, z), vet = vetores[chaves[k]];
        if (tipo === 'Texto' && fontPronta) regioes[z] = regiaoTextoExtra(fontPronta, params, z, geo.zonas[z].ajuste);
        if (tipo === 'Imagem' && vet) {
          if (!numCoresImagem(params, z)) regioes[z] = logoParaRegiao(vet, larguraImagemZonaExtra(params, z));
          else regioesCores(vet, larguraImagemZonaExtra(params, z)).cores.slice(0, 6).forEach((c: any, i: number) => {
            const m = malhaDeTriangulos(construirEmbutidosExtra(geo, { [z]: c.regiao })[z] ?? [], c.hex);
            if (m) { Object.assign(m.userData, { parte: `${z}_c${i + 1}`, corParam: `cor_${z}_${i + 1}`, hex: c.hex }); peca.add(m); }
          });
        }
      });
      const emb = construirEmbutidosExtra(geo, regioes);
      for (const z of zonas) add(emb[z] ?? [], '#FFFFFF', z);
    }
    peca.rotation.y = Math.PI / 2;
    const g = new THREE.Group();
    g.add(peca);
    const caixa = new THREE.Box3().setFromObject(g);
    peca.position.set(-(caixa.min.x + caixa.max.x) / 2, -caixa.min.y, -(caixa.min.z + caixa.max.z) / 2);
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);

  // cores: só os materiais, sem recalcular a geometria
  const cores: Record<string, string> = { suporte: corDe(params.cor_suporte, '#111111') };
  for (const z of zonas) cores[z] = corDe(params[`cor_${z}`], '#FFFFFF');
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const c = corParte(params, m, cores); if (c) (m.material as THREE.MeshStandardMaterial).color.set(c); });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Porta-chaves suporte de telemóvel dobrável (porta_chaves = "suporte_dobravel") — ver lib/portaChavesSuporte.ts ──
// Peça deitada como se imprime (z para cima → roda -90° em X); a aba roda no eixo da dobradiça com o
// slider "Abrir" (0 = fechado, 1 = encostada à lomba). Texto/imagem na aba (em cima e por baixo), com as
// cores das partes do 3MF; as imagens vêm do vetorizador (/api/vetorizar).
function PortaChavesSuportePreview({ params, abrir }: { params: Record<string, any>; abrir: number }) {
  const comTexto = ZONAS_PC.some((z) => usaTexto(params, z));
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Open Sans')] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);
  const chaves = ZONAS_PC.map((z) => chaveVetor(imagemZonaPC(params, z), numCoresZona(params, z)));
  const vetores = useVetores(chaves);
  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath, chaves.map((k) => !!vetores[k])]);
  const { grupo, pivo, abertura } = useMemo(() => {
    const geo = construirPortaChaves(params);
    const g = new THREE.Group();
    const add = (alvo: THREE.Object3D, tri: number[], cor: string, parte: string, extra: Record<string, any> = {}) => {
      const m = malhaDeTriangulos(tri, cor); if (m) { Object.assign(m.userData, { parte, ...extra }); alvo.add(m); }
    };
    add(g, geo.base, '#F472B6', 'corpo');
    // a aba (com os enchimentos) num pivô no eixo da dobradiça
    const [yh, za] = geo.eixo;
    const pv = new THREE.Group(); pv.position.set(0, yh, za);
    const abaG = new THREE.Group(); abaG.position.set(0, -yh, -za); pv.add(abaG);
    add(abaG, geo.aba, '#F472B6', 'corpo');
    ZONAS_PC.forEach((z, k) => {
      const vet = vetores[chaves[k]];
      const nc = numCoresZona(params, z), larg = larguraImagemZonaPC(params, z);
      const imagem = vet ? (nc ? { uma: [], cores: regioesCores(vet, larg).cores } : { uma: logoParaRegiao(vet, larg), cores: [] }) : null;
      const e = construirEnchimentosPC(geo, params, z, fontPronta, imagem);
      add(abaG, e.principal, '#FFFFFF', z);
      e.cores.forEach((c, i) => add(abaG, c.tri, c.hex, `${z}_c${i + 1}`, { corParam: `cor_${z}_${i + 1}`, hex: c.hex }));
    });
    g.add(pv);
    g.rotation.x = -Math.PI / 2;
    return { grupo: g, pivo: pv, abertura: geo.abertura };
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  useEffect(() => { pivo.rotation.x = -(abertura * Math.PI / 180) * abrir; }, [pivo, abertura, abrir]);
  const cores: Record<string, string> = { corpo: corDe(params.cor_corpo, '#F472B6') };
  for (const z of ZONAS_PC) cores[z] = corDe(params[`cor_${z}`], '#FFFFFF');
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const c = corParte(params, m, cores); if (c) (m.material as THREE.MeshStandardMaterial).color.set(c); });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Porta-chaves com imagem e texto por cima (porta_chaves = "imagem_texto") — ver lib/portaChavesExtra.ts ──
// A imagem vem do vetorizador (/api/vetorizar), como no ficheiro final (lib/logo.js): com "Cores da
// imagem" vetoriza a cores e, com AMS, cada cor é a sua peça (cor detetada até se escolher outra);
// sem AMS ou com "Uma cor", a imagem é uma peça só. Texto 1, texto 2 e contorno com as suas cores.
function PortaChavesImagemTextoPreview({ params }: { params: Record<string, any> }) {
  const comTexto = temTextoPCIT(params);
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Luckiest Guy')] ?? ETIQUETA_FONT_MAP['Luckiest Guy'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);
  const nc = numCoresPCIT(params);
  const chaves = [chaveVetor(imagemPCIT(params), nc, fundoDeParams(params))];
  const vetores = useVetores(chaves);
  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath, !!vetores[chaves[0]]]);
  const grupo = useMemo(() => {
    const vet = vetores[chaves[0]], larg = larguraImagemPCIT(params);
    let imagem = null;
    if (vet) {
      if (nc > 1) { const r = regioesCores(vet, larg); imagem = { uniao: r.uniao, cores: r.cores }; }
      else imagem = { uniao: logoParaRegiao(vet, larg), cores: [] };
    }
    const pecas = construirImagemTexto(params, fontPronta, imagem);
    const g = new THREE.Group();
    const add = (tri: number[], cor: string, parte: string, extra: Record<string, any> = {}) => {
      const m = malhaDeTriangulos(tri, cor); if (m) { Object.assign(m.userData, { parte, ...extra }); g.add(m); }
    };
    add(pecas.base, '#111111', 'base'); add(pecas.imagem, '#FFFFFF', 'imagem');
    pecas.cores.forEach((c, i) => add(c.tri, c.hex || PALETA_CORES_IMAGEM[i % PALETA_CORES_IMAGEM.length], `img_c${i + 1}`, { corParam: `cor_img_${i + 1}`, hex: c.hex }));
    add(pecas.texto_1, '#FFFFFF', 'texto_1'); add(pecas.texto_2, '#FACC15', 'texto_2'); add(pecas.contorno, '#111111', 'contorno');
    g.rotation.x = -Math.PI / 2;
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  const cores: Record<string, string> = {
    base: corDe(params.cor_base, '#111111'), imagem: corDe(params.cor_imagem, '#FFFFFF'),
    texto_1: corDe(params.cor_texto_1, '#FFFFFF'), texto_2: corDe(params.cor_texto_2, '#FACC15'), contorno: corDe(params.cor_contorno, '#111111'),
  };
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const c = corParte(params, m, cores); if (c) (m.material as THREE.MeshStandardMaterial).color.set(c); });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Porta-chaves com imagem e texto — frente e verso (porta_chaves = "frente_verso") — ver lib/portaChavesExtra.ts ──
// Cada face com a sua imagem (vetorizador /api/vetorizar) e os seus textos e cores. O verso fica
// virado para a mesa (embutido à face, espelhado): o botão "Virar" roda a peça 180° no eixo vertical
// do desenho (como quem vira o porta-chaves na mão) para se ver o verso por cima.
function imagemDoVetor(vet: any, larg: number, nc: number): ImagemPCIT {
  if (!vet) return null;
  if (nc > 1) { const r = regioesCores(vet, larg); return { uniao: r.uniao, cores: r.cores }; }
  return { uniao: logoParaRegiao(vet, larg), cores: [] };
}
function PortaChavesFrenteVersoPreview({ params, virado }: { params: Record<string, any>; virado: boolean }) {
  const comTexto = temTextoFV(params);
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Luckiest Guy')] ?? ETIQUETA_FONT_MAP['Luckiest Guy'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);
  const ncF = numCoresPCIT(params), ncV = numCoresVersoFV(params);
  const fundo = fundoDeParams(params);
  const chaves = [chaveVetor(imagemPCIT(params), ncF, fundo), chaveVetor(imagemVersoFV(params), ncV, fundo)];
  const vetores = useVetores(chaves);
  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath, chaves.map((k) => !!vetores[k])]);
  const grupo = useMemo(() => {
    const larg = larguraImagemPCIT(params);
    const pecas = construirFrenteVerso(params, fontPronta, imagemDoVetor(vetores[chaves[0]], larg, ncF), imagemDoVetor(vetores[chaves[1]], larg, ncV));
    const g = new THREE.Group();
    const add = (tri: number[], cor: string, parte: string, extra: Record<string, any> = {}) => {
      const m = malhaDeTriangulos(tri, cor); if (m) { Object.assign(m.userData, { parte, ...extra }); g.add(m); }
    };
    add(pecas.base, '#111111', 'base'); add(pecas.imagem, '#FFFFFF', 'imagem');
    pecas.cores.forEach((c, i) => add(c.tri, c.hex || PALETA_CORES_IMAGEM[i % PALETA_CORES_IMAGEM.length], `img_c${i + 1}`, { corParam: `cor_img_${i + 1}`, hex: c.hex }));
    add(pecas.texto_1, '#FFFFFF', 'texto_1'); add(pecas.texto_2, '#FACC15', 'texto_2'); add(pecas.contorno, '#111111', 'contorno');
    add(pecas.verso_imagem, '#FFFFFF', 'verso_imagem');
    pecas.verso_cores.forEach((c, i) => add(c.tri, c.hex || PALETA_CORES_IMAGEM[i % PALETA_CORES_IMAGEM.length], `verso_c${i + 1}`, { corParam: `cor_verso_${i + 1}`, hex: c.hex }));
    add(pecas.verso_texto_1, '#FFFFFF', 'verso_texto_1'); add(pecas.verso_texto_2, '#FACC15', 'verso_texto_2'); add(pecas.verso_contorno, '#111111', 'verso_contorno');
    const fora = new THREE.Group();
    fora.add(g);
    fora.rotation.x = -Math.PI / 2;
    return fora;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // virar: 180° em torno do eixo vertical do desenho (y), subindo a espessura para ficar em cima da grelha
  // altura total da peça (a frente pode estar à face: então não sobe acima da base)
  const imgRelevo = params.relevo_imagem_modo !== 'À face', txtRelevo = params.relevo_texto_modo !== 'À face';
  const espessura = (Number(params.espessura_base) || 2.4) + (imgRelevo ? Number(params.relevo_imagem) || 0.8 : 0) + (txtRelevo ? Number(params.relevo_texto) || 0.6 : 0);
  useEffect(() => {
    const g = grupo.children[0];
    if (!g) return;
    g.rotation.y = virado ? Math.PI : 0;
    g.position.z = virado ? espessura : 0;
  }, [grupo, virado, espessura]);
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  const cores: Record<string, string> = {
    base: corDe(params.cor_base, '#111111'), imagem: corDe(params.cor_imagem, '#FFFFFF'),
    texto_1: corDe(params.cor_texto_1, '#FFFFFF'), texto_2: corDe(params.cor_texto_2, '#FACC15'), contorno: corDe(params.cor_contorno, '#111111'),
    verso_imagem: corDe(params.cor_verso_imagem, '#FFFFFF'), verso_texto_1: corDe(params.cor_verso_texto_1, '#FFFFFF'),
    verso_texto_2: corDe(params.cor_verso_texto_2, '#FACC15'), verso_contorno: corDe(params.cor_verso_contorno, '#111111'),
  };
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const c = corParte(params, m, cores); if (c) (m.material as THREE.MeshStandardMaterial).color.set(c); });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Porta-chaves camisola de futebol às listras (porta_chaves = "camisola") — ver lib/portaChavesExtra.ts ──
function PortaChavesCamisolaPreview({ params }: { params: Record<string, any> }) {
  const comTexto = temTextoCamisola(params);
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Anton')] ?? ETIQUETA_FONT_MAP['Anton'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);
  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath]);
  const grupo = useMemo(() => {
    const pecas = construirCamisola(params, fontPronta);
    const g = new THREE.Group();
    const add = (tri: number[], cor: string, parte: string) => { const m = malhaDeTriangulos(tri, cor); if (m) { m.userData.parte = parte; g.add(m); } };
    add(pecas.cor_1, '#1E3A8A', 'cor_1'); add(pecas.cor_2, '#FFFFFF', 'cor_2'); add(pecas.texto, '#FACC15', 'texto');
    g.rotation.x = -Math.PI / 2;
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  const cores: Record<string, string> = { cor_1: corDe(params.cor_1, '#1E3A8A'), cor_2: corDe(params.cor_2, '#FFFFFF'), texto: corDe(params.cor_texto, '#FACC15') };
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const c = corParte(params, m, cores); if (c) (m.material as THREE.MeshStandardMaterial).color.set(c); });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Marcadores de copo com clip (marcador = "copo_clip") — ver lib/marcadoresCopo.ts ──
// A mesa como no ficheiro final (placas, clips, nomes, enfeite), z para cima → roda -90° em X.
function MarcadoresCopoPreview({ params }: { params: Record<string, any> }) {
  const comTexto = nomesMarcadores(params).some((n) => n);
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Pacifico')] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);
  const chaves = [chaveVetor(imagemEnfeite(params), numCoresEnfeite(params))];
  const vetores = useVetores(chaves);
  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath, !!vetores[chaves[0]]]);
  const grupo = useMemo(() => {
    const vet = vetores[chaves[0]], larg = Number(params.tamanho_enfeite) || 10, nc = numCoresEnfeite(params);
    const imagem = vet ? (nc ? { uma: [], cores: regioesCores(vet, larg).cores } : { uma: logoParaRegiao(vet, larg), cores: [] }) : null;
    const pecas = construirMarcadores(params, fontPronta, imagem);
    const g = new THREE.Group();
    const add = (tri: number[], cor: string, parte: string, extra: Record<string, any> = {}) => {
      const m = malhaDeTriangulos(tri, cor); if (m) { Object.assign(m.userData, { parte, ...extra }); g.add(m); }
    };
    add(pecas.placas, '#F472B6', 'corpo'); add(pecas.clips, '#F472B6', 'corpo');
    add(pecas.nomes, '#FFFFFF', 'nome'); add(pecas.enfeite, '#DC2626', 'enfeite');
    pecas.cores.forEach((c, i) => add(c.tri, c.hex, `enfeite_c${i + 1}`, { corParam: `cor_enfeite_${i + 1}`, hex: c.hex }));
    g.rotation.x = -Math.PI / 2;
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  const cores: Record<string, string> = { corpo: corDe(params.cor_corpo, '#F472B6'), nome: corDe(params.cor_nome, '#FFFFFF'), enfeite: corDe(params.cor_enfeite, '#DC2626') };
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const c = corParte(params, m, cores); if (c) (m.material as THREE.MeshStandardMaterial).color.set(c); });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Outros marcadores de copo (bailarina, boneco de gengibre, nome na borda) — ver lib/marcadoresCopoExtra.ts ──
// A mesa como no ficheiro final, centrada; z para cima → roda -90° em X. Cor de cada parte = cor_<parte>.
function MarcadoresExtraPreview({ params }: { params: Record<string, any> }) {
  const modelo = modeloMarcadorExtra(params)!;
  const comTexto = temNomesMarcadorExtra(params);
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || FONTE_OMISSAO[modelo])] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);
  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath]);
  const grupo = useMemo(() => {
    const g = new THREE.Group(), dentro = new THREE.Group();
    for (const [parte, tri] of Object.entries(construirMarcadorExtra(params, fontPronta))) {
      const m = malhaDeTriangulos(tri, COR_OMISSAO[parte] ?? '#FFFFFF');
      if (m) { m.userData.parte = parte; dentro.add(m); }
    }
    const caixa = new THREE.Box3().setFromObject(dentro);
    if (!caixa.isEmpty()) { const c = caixa.getCenter(new THREE.Vector3()); dentro.position.set(-c.x, -c.y, -caixa.min.z); }
    g.add(dentro);
    g.rotation.x = -Math.PI / 2;
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  useEffect(() => {
    grupo.traverse((o) => {
      const m = o as THREE.Mesh, parte = m.userData?.parte;
      if (parte) (m.material as THREE.MeshStandardMaterial).color.set(corDe(params[`cor_${parte}`], COR_OMISSAO[parte] ?? '#FFFFFF'));
    });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Marcador de copo com foto (marcador = "copo_foto") — ver lib/marcadoresCopoExtra.ts ──
// Gancho, palco, nome e rebordo iguais à bailarina; a silhueta vem da imagem carregada (vetorizador
// /api/vetorizar). Sem AMS (ou sem "Cores da imagem"): tudo numa peça só, uma cor, como a bailarina.
// Com AMS + "Cores da imagem": cada cor da imagem sai como a sua própria peça, já com a cor detetada
// por omissão (até o utilizador escolher outra).
function MarcadorFotoPreview({ params }: { params: Record<string, any> }) {
  const comTexto = temNomesMarcadorExtra(params);
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || FONTE_OMISSAO.foto)] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);
  const chaves = [chaveVetor(imagemCorpoFoto(params), numCoresCorpoFoto(params))];
  const vetores = useVetores(chaves);
  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath, !!vetores[chaves[0]]]);
  const grupo = useMemo(() => {
    const vet = vetores[chaves[0]], larg = larguraImagemFoto(params), nc = numCoresCorpoFoto(params);
    const imagem = vet ? (nc ? { uma: [], cores: regioesCores(vet, larg).cores } : { uma: logoParaRegiao(vet, larg), cores: [] }) : null;
    const pecas = construirMarcadorFoto(params, fontPronta, imagem);
    const g = new THREE.Group();
    const add = (tri: number[], cor: string, parte: string, extra: Record<string, any> = {}) => {
      const m = malhaDeTriangulos(tri, cor); if (m) { Object.assign(m.userData, { parte, ...extra }); g.add(m); }
    };
    add(pecas.corpo, '#111111', 'corpo'); add(pecas.nome, '#F472B6', 'nome'); add(pecas.acento, '#E0A526', 'acento');
    pecas.cores.forEach((c, i) => add(c.tri, c.hex || PALETA_CORES_IMAGEM[i % PALETA_CORES_IMAGEM.length], `corpo_c${i + 1}`, { corParam: `cor_corpo_${i + 1}`, hex: c.hex }));
    g.rotation.x = -Math.PI / 2;
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  const cores: Record<string, string> = { corpo: corDe(params.cor_corpo, COR_OMISSAO.corpo), nome: corDe(params.cor_nome, COR_OMISSAO.nome), acento: corDe(params.cor_acento, COR_OMISSAO.acento) };
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const c = corParte(params, m, cores); if (c) (m.material as THREE.MeshStandardMaterial).color.set(c); });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Decoração (vasos, taça, porta-velas, estrela) — ver lib/decoracao.ts ──
// As peças são geradas com z para cima (como no .scad); roda-se -90° em X para ficarem de pé na grelha.
function DecoracaoPreview({ params }: { params: Record<string, any> }) {
  const modelo = modeloDecoracao(params);
  const geomKey = JSON.stringify(params);
  const malha = useMemo(() => malhaDeTriangulos(construirDecoracao(params), modelo ? COR_DECORACAO[modelo] : '#38BDF8'), [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { malha?.geometry.dispose(); (malha?.material as THREE.Material | undefined)?.dispose(); }, [malha]);
  return malha ? <primitive object={malha} rotation={[-Math.PI / 2, 0, 0]} /> : null;
}

// ── Decoração de Natal (rena, anjo, gorro, casinha, cena com luz, silhueta, árvore com nomes) ──
// Ver lib/natalDeco.ts. Peças com z para cima (como no .scad) → roda -90° em X. A fonte só se
// carrega para os modelos com texto (árvore com nomes, bola de Natal).
function NatalDecoPreview({ params }: { params: Record<string, any> }) {
  const m = modeloNatalDeco(params);
  const comTexto = !!m && NATAL_COM_TEXTO.includes(m);
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Luckiest Guy')] ?? ETIQUETA_FONT_MAP['Luckiest Guy'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);
  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify(params);
  const grupo = useMemo(() => {
    const g = new THREE.Group();
    for (const { geo, cor } of construirNatalDeco(params, fontPronta)) {
      g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: cor, metalness: 0.1, roughness: 0.5, side: THREE.DoubleSide })));
    }
    g.rotation.x = -Math.PI / 2;
    return g;
  }, [geomKey, fontPronta]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  return <primitive object={grupo} />;
}

// ── Árvores de Natal — ver lib/arvoresNatal.ts ──
// Árvore verde e estrela dourada (no STL vão no mesmo polyhedron); z para cima → roda -90° em X.
function ArvoreNatalPreview({ params }: { params: Record<string, any> }) {
  const geomKey = JSON.stringify(params);
  const grupo = useMemo(() => {
    const { arvore, estrela } = construirArvoreNatal(params);
    const g = new THREE.Group();
    const a = malhaDeTriangulos(arvore, '#16A34A'); if (a) g.add(a);
    const e = malhaDeTriangulos(estrela, '#FACC15'); if (e) g.add(e);
    g.rotation.x = -Math.PI / 2;
    return g;
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  return <primitive object={grupo} />;
}

// ── Enfeites de Natal (placa a 2 cores) — ver lib/enfeitesNatal.ts ──
// A fonte só se carrega quando há nome; mudar as cores só muda os materiais.
function EnfeiteNatalPreview({ params }: { params: Record<string, any> }) {
  const comNome = temNome(params);
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Luckiest Guy')] ?? ETIQUETA_FONT_MAP['Luckiest Guy'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comNome) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comNome]);

  const geomKey = JSON.stringify([params.forma, params.tamanho, params.largura_linha, params.espessura, comNome ? params.nome : '', comNome ? fontPath : '']);
  const fontPronta = comNome && font ? font : null;
  const grupo = useMemo(() => {
    const { base, relevo } = construirEnfeite(params, fontPronta);
    const g = new THREE.Group();
    const mb = new THREE.Mesh(base, new THREE.MeshStandardMaterial({ metalness: 0.1, roughness: 0.55 }));
    const mr = new THREE.Mesh(relevo, new THREE.MeshStandardMaterial({ metalness: 0.35, roughness: 0.35 }));
    mb.userData.parte = 'base'; mr.userData.parte = 'relevo';
    g.add(mb, mr);
    centerGroupXY(g);
    return g;
  }, [geomKey, fontPronta]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);

  const cores = coresEnfeite(params);
  useEffect(() => {
    grupo.traverse((o) => { const m = o as THREE.Mesh; const parte = m.userData?.parte as 'base' | 'relevo' | undefined; if (parte) (m.material as THREE.MeshStandardMaterial).color.set(cores[parte]); });
  }, [grupo, cores.base, cores.relevo]);
  return <primitive object={grupo} />;
}

// ── Caixa dobrável — ver lib/caixaDobravel.ts ──
// Cada painel é um prisma (sem os chanfros, só visual) na posição da planificação; `dobra`
// (0 = plana, como sai da impressora; 1 = fechada) roda os painéis em torno das dobradiças.
function CaixaDobravelPreview({ params, dobra }: { params: Record<string, any>; dobra: number }) {
  const geomKey = JSON.stringify([params.largura, params.profundidade, params.altura, params.espessura]);
  const { pain, grupos, raiz } = useMemo(() => {
    const m = medidasCaixa(params);
    const pain = planificacao(params);
    const raiz = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#C08552', roughness: 0.6, metalness: 0.05 });
    const grupos: Record<string, THREE.Group> = {};
    const rect = ([x0, y0, x1, y1]: number[], sh: THREE.Shape | THREE.Path = new THREE.Shape()) => {
      sh.moveTo(x0, y0); sh.lineTo(x1, y0); sh.lineTo(x1, y1); sh.lineTo(x0, y1); sh.lineTo(x0, y0); return sh;
    };
    for (const q of pain) {
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      const sh = rect(q.r) as THREE.Shape;
      for (const f of q.furos) sh.holes.push(rect(f, new THREE.Path()) as THREE.Path);
      const shapes = [sh, ...q.extra.map((r) => rect(r) as THREE.Shape)];
      const geo = new THREE.ExtrudeGeometry(shapes, { depth: m.t, bevelEnabled: false });
      g.add(new THREE.Mesh(geo, mat));
      grupos[q.id] = g;
      raiz.add(g);
    }
    raiz.position.set(-m.L / 2, -m.P / 2, 0);
    return { pain, grupos, raiz };
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(raiz), [raiz]);
  useEffect(() => {
    const M = dobrar(pain, dobra);
    for (const q of pain) { grupos[q.id].matrix.fromArray(M[q.id]); grupos[q.id].matrixWorldNeedsUpdate = true; }
  }, [pain, grupos, dobra]);
  return <primitive object={raiz} />;
}

// ── Nome flexível: letras com dobradiças — ver lib/nomeFlexivel.ts ──
function NomeFlexivelPreview({ params }: { params: Record<string, any> }) {
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Luckiest Guy')] ?? ETIQUETA_FONT_MAP['Luckiest Guy'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath]);
  const chave = JSON.stringify([params.nome, params.tamanho, params.espessura, params.barra, params.folga, params.teste_folgas, params.cor_impares, params.cor_pares]);
  const grupo = useMemo(() => {
    if (!font) return null;
    const g = construirNomeFlexivel(params, font);
    centerGroupXY(g);
    return g;
  }, [font, chave]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (grupo) libertarGrupo(grupo); }, [grupo]);
  return grupo ? <primitive object={grupo} /> : null;
}

// ── Caixa PCB: corpo + tampa (lado a lado, como o STL) — ver lib/caixaPcb.ts ──
function CaixaPcbPreview({ params }: { params: Record<string, any> }) {
  const chave = JSON.stringify(params);
  const grupo = useMemo(() => {
    const g = construirCaixaPcb(params);
    const box = new THREE.Box3().setFromObject(g);
    const c = new THREE.Vector3(); box.getCenter(c);
    g.position.set(-c.x, -c.y, 0);
    g.userData.tamanho = box.getSize(new THREE.Vector3()).length();
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  useEffect(() => () => libertarCaixaPcb(grupo), [grupo]);

  // enquadra a peça uma vez (as caixas vão de ~40 a 300 mm); depois o utilizador controla a câmara
  const { camera } = useThree();
  const enquadrado = useRef(false);
  useEffect(() => {
    if (enquadrado.current) return;
    enquadrado.current = true;
    const d = Math.max(120, Number(grupo.userData.tamanho) * 1.1);
    camera.position.set(0, -d * 0.8, d * 0.7);
    camera.lookAt(0, 0, 0);
  }, [camera, grupo]);

  return <primitive object={grupo} />;
}

// ── Letras Decorativas: letra inicial + nome encaixado, cores ao vivo ──
function LetraNomePreview({ params }: { params: Record<string, any> }) {
  const [group, setGroup] = useState<THREE.Group | null>(null);
  const meshRefs = useRef<{ letra?: THREE.Mesh; nome?: THREE.Mesh }>({});

  const letra            = String(params.letra || 'H').slice(0, 1) || ' ';
  const nome              = String(params.nome || '');
  const fonteInicialName  = String(params.fonte_inicial || 'Moderno');
  const fonteNomeName     = String(params.fonte_nome || 'Cursiva Elegante');
  const altura            = Number(params.altura ?? 150);
  // tamanho_nome é um parâmetro independente (antes vinha fixo em altura*0.38) —
  // o fallback preserva o preview enquanto a migração da BD não corre.
  const tamanhoNome       = Number(params.tamanho_nome ?? altura * 0.38);
  const espessuraInicial  = Number(params.espessura_inicial ?? 15);
  const espessuraNome     = Number(params.espessura_nome ?? 8);
  const sobreposicao      = Number(params.sobreposicao ?? 3);
  const posicaoNome       = Number(params.posicao_nome ?? 0);
  const corLetra          = String(params.cor_letra || '#16d8aa');
  const corNome           = String(params.cor_nome || '#f3f3f0');

  const fontInicialPath = LETRA_FONT_MAP[fonteInicialName] ?? LETRA_FONT_MAP['Moderno'];
  const fontNomePath    = NOME_FONT_MAP[fonteNomeName] ?? NOME_FONT_MAP['Cursiva Elegante'];

  // Chave de dependências geométricas — NÃO inclui cor (a cor é aplicada à parte, sem recarregar fontes)
  const geometryKey = JSON.stringify({
    letra, nome, fonteInicialName, fonteNomeName,
    altura, tamanhoNome, espessuraInicial, espessuraNome, sobreposicao, posicaoNome,
  });

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      new Promise<any>((resolve, reject) => new FontLoader().load(fontInicialPath, resolve, undefined, reject)),
      new Promise<any>((resolve, reject) => new FontLoader().load(fontNomePath, resolve, undefined, reject)),
    ])
      .then(([fontInicial, fontNome]) => {
        if (cancelled) return;
        const grp = new THREE.Group();

        // Letra inicial (corpo_caixa)
        const geomLetra = new TextGeometry(letra, {
          font: fontInicial, size: altura, height: espessuraInicial, curveSegments: 16,
        });
        geomLetra.computeBoundingBox();
        const bb = geomLetra.boundingBox!;
        geomLetra.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, 0);
        const matLetra = new THREE.MeshStandardMaterial({ color: corLetra, metalness: 0.15, roughness: 0.4 });
        const meshLetra = new THREE.Mesh(withCreasedNormals(geomLetra, 30), matLetra);
        meshRefs.current.letra = meshLetra;
        grp.add(meshLetra);

        // Nome decorativo (tampa_caixa) — encaixado perto da face frontal da letra
        if (nome) {
          const geomNome = new TextGeometry(nome, {
            font: fontNome, size: tamanhoNome, height: espessuraNome, curveSegments: 12,
          });
          geomNome.computeBoundingBox();
          const nb = geomNome.boundingBox!;
          geomNome.translate(-(nb.max.x + nb.min.x) / 2, -(nb.max.y + nb.min.y) / 2 + posicaoNome, 0);
          const matNome = new THREE.MeshStandardMaterial({ color: corNome, metalness: 0.1, roughness: 0.35 });
          const meshNome = new THREE.Mesh(withCreasedNormals(geomNome, 30), matNome);
          meshNome.position.z = espessuraInicial - sobreposicao;
          meshRefs.current.nome = meshNome;
          grp.add(meshNome);
        } else {
          meshRefs.current.nome = undefined;
        }

        setGroup(grp);
      })
      .catch((err) => console.error('Erro ao carregar fontes (Letra com Nome):', err));

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometryKey, fontInicialPath, fontNomePath]);

  // Cor ao vivo: só actualiza o material, sem recarregar fontes/geometria
  useEffect(() => {
    if (meshRefs.current.letra) {
      (meshRefs.current.letra.material as THREE.MeshStandardMaterial).color.set(corLetra);
    }
    if (meshRefs.current.nome) {
      (meshRefs.current.nome.material as THREE.MeshStandardMaterial).color.set(corNome);
    }
  }, [corLetra, corNome, group]);

  if (!group) return null;
  return <primitive object={group} />;
}

// Constrói a "ponte" (hull de dois círculos iguais = cápsula) entre a argola
// e o início do texto, com um furo circular no centro da argola — replica
// ponte_base_2d()/o furo do template OpenSCAD (Docker:
// templates/portachaves_nome_multicor.scad).
function buildBridgeShape(radius: number, holeR: number, textoX: number, furoY: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, furoY + radius);
  shape.lineTo(textoX, furoY + radius);
  shape.absarc(textoX, furoY, radius, Math.PI / 2, -Math.PI / 2, true);
  shape.lineTo(0, furoY - radius);
  shape.absarc(0, furoY, radius, -Math.PI / 2, Math.PI / 2, true);

  const hole = new THREE.Path();
  hole.absarc(0, furoY, holeR, 0, Math.PI * 2, false);
  shape.holes.push(hole);
  return shape;
}

// Offset (buffer) real via Clipper — a mesma classe de algoritmo (Vatti
// clipping) usada por ferramentas de CNC/corte a laser para "engordar" um
// contorno com segurança. As três tentativas anteriores (bevel do
// ExtrudeGeometry, escala a partir de um centro, offset por vértice caseiro)
// falhavam de formas diferentes em cantos/traços que se aproximam demasiado
// uns dos outros — um offset "ingénuo" (vértice a vértice) pode ficar
// auto-intersectado quando `offsetMm` é maior do que a folga local (ex:
// traços finos ou cantos apertados de uma fonte bold/geométrica como a
// Anton), o que dava origem aos "picos" mesmo depois de limitar o desvio por
// vértice. O Clipper resolve esses auto-cruzamentos correctamente (é
// literalmente para isso que existe), incluindo o encolhimento/desaparecimento
// dos "olhos" das letras (a, e, o, ...) à medida que o contorno engrossa —
// tal como o minkowski real do OpenSCAD.
const CLIPPER_SCALE = 1000; // ~3 casas decimais de precisão em mm

function toClipperPath(pts: THREE.Vector2[]): ClipperLib.IntPoint[] {
  return pts.map(p => ({ X: Math.round(p.x * CLIPPER_SCALE), Y: Math.round(p.y * CLIPPER_SCALE) }));
}
function fromClipperPath(path: ClipperLib.IntPoint[]): THREE.Vector2[] {
  return path.map(p => new THREE.Vector2(p.X / CLIPPER_SCALE, p.Y / CLIPPER_SCALE));
}

// ── Reconstrói o "contorno" (minkowski com um círculo) do OpenSCAD via
// offset geométrico real (Clipper) de todas as letras em conjunto — feito
// de uma vez só para a palavra toda, para o Clipper também soldar
// naturalmente letras adjacentes que se toquem/sobreponham, tal como o
// minkowski real (que opera sobre a região 2D da palavra inteira).
// Contornos (limpos + com offset) do texto, em Paths do Clipper — usado
// sozinho (mid/topo) ou combinado com outra forma antes de extrudir (base,
// que precisa de se soldar com a ponte/argola — ver buildBaseLayerGeometry).
function getOffsetTextClipperPaths(font: any, text: string, size: number, offsetMm: number): ClipperLib.Paths {
  const shapes: THREE.Shape[] = font.generateShapes(text, size);
  const cleanAll: ClipperLib.Paths = [];
  for (const shape of shapes) {
    const { shape: outerPts, holes: holePtsArr } = shape.extractPoints(24);
    const rawPaths = [toClipperPath(outerPts), ...holePtsArr.map(toClipperPath)];
    // Alguns floreados de fontes cursivas (ex: maiúsculas da Pacifico) têm o
    // próprio contorno auto-intersectado — o ClipperOffset espera um
    // polígono simples à entrada, por isso limpamos primeiro com
    // SimplifyPolygons (regra non-zero), que resolve esses cruzamentos e as
    // relações buraco/sólido correctamente antes do offset em si.
    cleanAll.push(...ClipperLib.Clipper.SimplifyPolygons(rawPaths, ClipperLib.PolyFillType.pftNonZero));
  }
  if (offsetMm <= 0.05) return cleanAll;
  const co = new ClipperLib.ClipperOffset(2, 0.1 * CLIPPER_SCALE);
  co.AddPaths(cleanAll, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const tree = new ClipperLib.PolyTree();
  co.Execute(tree, offsetMm * CLIPPER_SCALE);
  return ClipperLib.Clipper.PolyTreeToPaths(tree);
}

function translateClipperPaths(paths: ClipperLib.Paths, dxMm: number): ClipperLib.Paths {
  const dx = Math.round(dxMm * CLIPPER_SCALE);
  return paths.map(path => path.map(p => ({ X: p.X + dx, Y: p.Y })));
}

function boundsYOfClipperPaths(paths: ClipperLib.Paths): { minY: number; maxY: number } {
  let minY = Infinity, maxY = -Infinity;
  for (const path of paths) for (const p of path) { if (p.Y < minY) minY = p.Y; if (p.Y > maxY) maxY = p.Y; }
  return { minY: minY / CLIPPER_SCALE, maxY: maxY / CLIPPER_SCALE };
}

function extrudeFromExPolyTree(tree: ClipperLib.PolyTree, depth: number): THREE.BufferGeometry {
  const exPolys = ClipperLib.JS.PolyTreeToExPolygons(tree);
  const shapes = exPolys.map(ep => {
    const s = new THREE.Shape(fromClipperPath(ep.outer));
    for (const h of ep.holes) s.holes.push(new THREE.Path(fromClipperPath(h)));
    return s;
  });
  return new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 24 });
}

function buildOffsetTextGeometry(font: any, text: string, size: number, depth: number, offsetMm: number): THREE.BufferGeometry {
  const shapes: THREE.Shape[] = font.generateShapes(text, size);
  // Mesmo sem offset, passa sempre pelo Clipper (SimplifyPolygons) — algumas
  // fontes cursivas/decorativas (ex.: Lobster) têm o próprio contorno do
  // glifo auto-intersectado; extrudir isso directamente (THREE.ExtrudeGeometry
  // sem limpeza) rasga a malha em ExPolygons mal formados. offsetMm=0 no
  // ClipperOffset.Execute funciona como "limpeza pura", sem alargar/encolher.
  const co = new ClipperLib.ClipperOffset(2, 0.1 * CLIPPER_SCALE);
  for (const shape of shapes) {
    const { shape: outerPts, holes: holePtsArr } = shape.extractPoints(24);
    const rawPaths = [toClipperPath(outerPts), ...holePtsArr.map(toClipperPath)];
    const cleanPaths = ClipperLib.Clipper.SimplifyPolygons(rawPaths, ClipperLib.PolyFillType.pftNonZero);
    co.AddPaths(cleanPaths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  }
  const tree = new ClipperLib.PolyTree();
  // Delta mínimo de 0.01mm em vez de 0 exacto — um offset genuíno (ainda que
  // imperceptível) resolve auto-interseções em glifos complexos (maiúsculas
  // decorativas tipo Lobster) de forma mais robusta do que um delta zero.
  co.Execute(tree, Math.max(offsetMm, 0.01) * CLIPPER_SCALE);
  return extrudeFromExPolyTree(tree, depth);
}

// Camada base: solda o texto (já com offset) com a ponte/argola numa ÚNICA
// geometria via união booleana do Clipper, em vez de duas malhas
// independentes sobrepostas — duas malhas distintas com faces coincidentes
// na fronteira entre letras e ponte dão z-fighting visto quase a direito
// por cima (confirmado ao vivo: o ruído desaparecia em ângulos oblíquos —
// assinatura de faces quase coplanares de malhas diferentes, não um
// defeito na silhueta em si).
function buildBaseLayerGeometry(
  font: any, text: string, size: number, altura: number, offsetMm: number,
  bridgeRadius: number, furoR: number, textoX: number
): THREE.BufferGeometry {
  const textPaths = translateClipperPaths(getOffsetTextClipperPaths(font, text, size, offsetMm), textoX);
  const { minY, maxY } = boundsYOfClipperPaths(textPaths);
  const furoY = (minY + maxY) / 2;

  const bridgeShape = buildBridgeShape(bridgeRadius, furoR, textoX, furoY);
  const { shape: bridgeOuterPts, holes: bridgeHolePtsArr } = bridgeShape.extractPoints(24);
  const bridgePaths = [toClipperPath(bridgeOuterPts), ...bridgeHolePtsArr.map(toClipperPath)];

  const c = new ClipperLib.Clipper();
  c.AddPaths(textPaths, ClipperLib.PolyType.ptSubject, true);
  c.AddPaths(bridgePaths, ClipperLib.PolyType.ptSubject, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(ClipperLib.ClipType.ctUnion, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);

  return extrudeFromExPolyTree(tree, altura);
}

// ── Porta-chaves de texto com patamares: nome empilhado em até 3 níveis,
// cada nível um pouco mais "gordo" que o de cima (para trocar de filamento
// por camada) — replica templates/portachaves_nome_multicor.scad ──
const PATAMARES_DEFAULT_COLORS = ['#93c5fd', '#60a5fa', '#1e3a5f'];

function PatamaresKeyPreview({ params, colors }: { params: Record<string, any>; colors?: string[] }) {
  const [group, setGroup] = useState<THREE.Group | null>(null);
  const matRefs = useRef<THREE.MeshStandardMaterial[]>([]);

  const fontPath = FONT_MAP[String(params.fonte || '')] ?? FONT_MAP['Aladin'];

  const depsKey = JSON.stringify({
    nome: params.nome, fonte: params.fonte, tamanho: params.tamanho,
    numCores: params.num_cores, altura: params.altura,
    offset1: params.offset_cor1, offset2: params.offset_cor2,
  });

  useEffect(() => {
    let cancelled = false;

    const nome     = String(params.nome ?? 'Nome');
    const tamanho  = Number(params.tamanho ?? 20);
    const numCores = Math.max(1, Math.min(3, Number(params.num_cores ?? 3)));
    const altura   = Number(params.altura ?? 2);
    const offset1  = Number(params.offset_cor1 ?? 4);
    const offset2  = Number(params.offset_cor2 ?? 2);

    // Argola: furo de 5mm de diâmetro, parede de 2mm à volta
    const furoR  = 2.5;
    const parede = 2.0;
    const lobeR  = furoR + parede;
    const textoX = lobeR + 1.0;

    new FontLoader().load(fontPath, (font) => {
      if (cancelled) return;
      const grp = new THREE.Group();

      // Camada base (cor 1): texto com offset (só se houver mais níveis), já
      // soldado com a ponte/argola numa única geometria (ver buildBaseLayerGeometry)
      const rBase = numCores >= 2 ? offset1 : 0;
      const baseGeom = buildBaseLayerGeometry(font, nome, tamanho, altura, rBase, lobeR + rBase, furoR, textoX);

      const initialColors = colors ?? PATAMARES_DEFAULT_COLORS;
      const newMats: THREE.MeshStandardMaterial[] = [];

      const baseMat = new THREE.MeshStandardMaterial({ color: initialColors[0] ?? PATAMARES_DEFAULT_COLORS[0], metalness: 0.1, roughness: 0.4 });
      newMats.push(baseMat);
      grp.add(new THREE.Mesh(withCreasedNormals(baseGeom, 30), baseMat));

      // Camada intermédia (cor 2) — só com 3 níveis
      if (numCores === 3) {
        const midGeom = buildOffsetTextGeometry(font, nome, tamanho, altura, offset2);
        midGeom.translate(textoX, 0, altura);
        const midMat = new THREE.MeshStandardMaterial({ color: initialColors[1] ?? PATAMARES_DEFAULT_COLORS[1], metalness: 0.1, roughness: 0.4 });
        newMats.push(midMat);
        grp.add(new THREE.Mesh(withCreasedNormals(midGeom, 30), midMat));
      }

      // Camada de topo (letras puras, sem offset) — a partir de 2 níveis
      if (numCores >= 2) {
        const topGeom = new TextGeometry(nome, { font, size: tamanho, height: altura, curveSegments: 24 });
        topGeom.translate(textoX, 0, altura * (numCores === 3 ? 2 : 1));
        const topMat = new THREE.MeshStandardMaterial({ color: initialColors[numCores === 3 ? 2 : 1] ?? PATAMARES_DEFAULT_COLORS[2], metalness: 0.2, roughness: 0.3 });
        newMats.push(topMat);
        grp.add(new THREE.Mesh(withCreasedNormals(topGeom, 30), topMat));
      }

      // Centrar o conjunto em X/Y
      const box = new THREE.Box3().setFromObject(grp);
      const center = new THREE.Vector3();
      box.getCenter(center);
      grp.position.set(-center.x, -center.y, 0);

      matRefs.current = newMats;
      setGroup(grp);
    });

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey, fontPath]);

  // Cor ao vivo: só actualiza os materiais, sem recarregar fontes/geometria.
  // matRefs[i] corresponde sempre à cor do Nível i+1 (base=0, intermédio=1,
  // topo=2 ou 1 se só houver 2 níveis) — a ordem de criação acima já garante isto.
  useEffect(() => {
    const c = colors ?? PATAMARES_DEFAULT_COLORS;
    matRefs.current.forEach((mat, i) => {
      mat.color.set(c[i] ?? PATAMARES_DEFAULT_COLORS[i] ?? '#ffffff');
    });
  }, [colors, group]);

  if (!group) return null;
  return <primitive object={group} />;
}

// Aplica um offset Clipper a um conjunto de paths já limpos — qualquer sinal
// (positivo alarga, negativo encolhe) — ao contrário de getOffsetTextClipperPaths,
// que só trata offsets positivos correctamente (usada para a moldura da caixa
// de luz, que precisa de encolher para abrir a cavidade da parede).
function offsetClipperPaths(paths: ClipperLib.Paths, offsetMm: number): ClipperLib.Paths {
  if (offsetMm === 0) return paths;
  const co = new ClipperLib.ClipperOffset(2, 0.1 * CLIPPER_SCALE);
  co.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const tree = new ClipperLib.PolyTree();
  co.Execute(tree, offsetMm * CLIPPER_SCALE);
  return ClipperLib.Clipper.PolyTreeToPaths(tree);
}

function centerGroupXY(grp: THREE.Group) {
  const box = new THREE.Box3().setFromObject(grp);
  const center = new THREE.Vector3();
  box.getCenter(center);
  grp.position.set(-center.x, -center.y, 0);
}

// ── Letra Inicial Caixa de Luz (estilo "moldura") — replica o scad_template
// do backend (Maker_Pro_docker_Prod/scripts/update_letras_caixa_luz_template_v2.sql):
// moldura = letra alargada por borda_moldura; casca oca (paredes + frente
// difusora); nome encaixado (sobreposicao mm para dentro) na frente; tampa
// traseira com lábio de encaixe. Cada peça é um STL separado (ver descrição
// do produto). `pecas` controla quais são mostradas em conjunto no preview —
// por omissão só a peça do "modo" selecionado (peça única).
//
// Nomenclatura do "modo" (vem do backend, não mudei): "corpo" = casca,
// "tampa" = a peça do NOME (não a tampa traseira!), "traseira" = tampa
// traseira. Mantive os nomes internos wantNome/wantTraseira só no preview
// para não confundir, mas os valores brutos em `pecas`/`modo` são sempre
// 'corpo'/'tampa'/'traseira'.

// Centra um conjunto de paths Clipper no seu próprio bounding box — replica
// halign="center", valign="center" do text() no OpenSCAD (letra_2d()/
// silhueta_nome()), que o font.generateShapes() do three.js não faz sozinho
// (ancora no ponto de origem/baseline natural do glifo, não no centro).
function centerClipperPaths(paths: ClipperLib.Paths): ClipperLib.Paths {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const path of paths) for (const p of path) {
    if (p.X < minX) minX = p.X; if (p.X > maxX) maxX = p.X;
    if (p.Y < minY) minY = p.Y; if (p.Y > maxY) maxY = p.Y;
  }
  const cx = Math.round((minX + maxX) / 2), cy = Math.round((minY + maxY) / 2);
  return paths.map(path => path.map(p => ({ X: p.X - cx, Y: p.Y - cy })));
}

// Moldura da letra: PolyTree Clipper num offset arbitrário (qualquer sinal).
// Centrada (ver centerClipperPaths) para que todas as peças derivadas
// (paredes, frente, tampa traseira) fiquem alinhadas com o centro da letra.
function molduraPolyTree(font: any, char: string, size: number, offsetMm: number): ClipperLib.PolyTree {
  const rawPaths = centerClipperPaths(getOffsetTextClipperPaths(font, char, size, 0));
  const co = new ClipperLib.ClipperOffset(2, 0.1 * CLIPPER_SCALE);
  co.AddPaths(rawPaths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const tree = new ClipperLib.PolyTree();
  co.Execute(tree, offsetMm * CLIPPER_SCALE);
  return tree;
}

// Moldura sólida extrudida a um offset e profundidade dados (frente difusora,
// placa da tampa traseira, etc.).
function buildMolduraGeometry(font: any, char: string, size: number, offsetMm: number, depth: number): THREE.BufferGeometry {
  return extrudeFromExPolyTree(molduraPolyTree(font, char, size, offsetMm), depth);
}

// Anel entre dois offsets da moldura (diferença booleana Clipper) — dá a
// "casca" oca das paredes, incluindo os buracos próprios da letra (ex.: os
// olhos do "B"/"O"), que o Clipper resolve correctamente.
function buildMolduraRingGeometry(font: any, char: string, size: number, outerOffsetMm: number, innerOffsetMm: number, depth: number): THREE.BufferGeometry {
  const outerPaths = ClipperLib.Clipper.PolyTreeToPaths(molduraPolyTree(font, char, size, outerOffsetMm));
  const innerPaths = ClipperLib.Clipper.PolyTreeToPaths(molduraPolyTree(font, char, size, innerOffsetMm));
  const c = new ClipperLib.Clipper();
  c.AddPaths(outerPaths, ClipperLib.PolyType.ptSubject, true);
  c.AddPaths(innerPaths, ClipperLib.PolyType.ptClip, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(ClipperLib.ClipType.ctDifference, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return extrudeFromExPolyTree(tree, depth);
}

function CaixaLuzPreview({ params, pecas }: { params: Record<string, any>; pecas?: string[] }) {
  const [group, setGroup] = useState<THREE.Group | null>(null);

  const modo             = String(params.modo || 'corpo');
  const letra             = String(params.letra || 'A').slice(0, 1) || ' ';
  const fonteInicialName  = String(params.fonte_inicial || 'Moderno');
  const altura            = Number(params.altura ?? 150);
  const nome              = String(params.nome || 'Athreya');
  const fonteNomeName     = String(params.fonte_nome || 'Lobster');
  const tamanhoNome       = Number(params.tamanho_nome ?? 60);
  const bordaMoldura      = Number(params.borda_moldura ?? 8);
  const espessuraInicial  = Number(params.espessura_inicial ?? 14);
  const espessuraFrenteIn = Number(params.espessura_frente ?? 2);
  const paredeLuz         = Number(params.parede_luz ?? 2.4);
  const espessuraTraseira = Number(params.espessura_traseira ?? 2);
  const encaixeTraseira   = Number(params.encaixe_traseira ?? 4);
  const sobreposicao      = Number(params.sobreposicao ?? 2.5);
  const espessuraNome     = Number(params.espessura_nome ?? 10);
  const posicaoNome       = Number(params.posicao_nome ?? 0);
  const posicaoNomeX      = Number(params.posicao_nome_x ?? 0);
  const rotacaoNome       = Number(params.rotacao_nome ?? 0);
  const furoPos           = String(params.furo_pos || 'Nenhum');
  const furoCabo          = Number(params.furo_cabo ?? 6);
  const furoAltura        = Number(params.furo_altura ?? -50);
  const furoPosX          = Number(params.furo_pos_x ?? 0);

  // Derivados — mesmas fórmulas do scad_template.
  const frente = Math.min(espessuraFrenteIn, espessuraInicial - 0.6);
  const folga  = 0.35;

  const pecasAtivas  = pecas && pecas.length > 0 ? pecas : [modo];
  const wantCorpo    = pecasAtivas.includes('corpo');
  const wantNome     = pecasAtivas.includes('tampa');    // 'tampa' no schema = nome
  const wantTraseira = pecasAtivas.includes('traseira');
  const montagem     = wantCorpo && (wantNome || wantTraseira); // corpo é a peça-âncora

  const fontInicialPath = LETRA_FONT_MAP[fonteInicialName] ?? LETRA_FONT_MAP['Moderno'];
  const fontNomePath    = FONT_MAP[fonteNomeName] ?? FONT_MAP['Lobster'];

  const depsKey = JSON.stringify({
    wantCorpo, wantNome, wantTraseira, letra, fonteInicialName, altura, nome, fonteNomeName,
    tamanhoNome, bordaMoldura, espessuraInicial, espessuraFrenteIn, paredeLuz,
    espessuraTraseira, encaixeTraseira, sobreposicao, espessuraNome, posicaoNome, posicaoNomeX,
    rotacaoNome, furoPos, furoCabo, furoAltura, furoPosX,
  });

  useEffect(() => {
    let cancelled = false;
    const needFontLetra = wantCorpo || wantTraseira;
    const needFontNome  = wantNome;

    Promise.all([
      needFontLetra ? new Promise<any>((resolve, reject) => new FontLoader().load(fontInicialPath, resolve, undefined, reject)) : Promise.resolve(null),
      needFontNome  ? new Promise<any>((resolve, reject) => new FontLoader().load(fontNomePath, resolve, undefined, reject))    : Promise.resolve(null),
    ]).then(([fontLetra, fontNome]) => {
      if (cancelled) return;
      const grp = new THREE.Group();

      if (wantCorpo) {
        // Paredes ocas: moldura(borda_moldura) menos moldura(borda_moldura-parede_luz),
        // altura espessura_inicial-frente, abertas atrás (z=0) para a fita LED.
        const wallGeom = buildMolduraRingGeometry(
          fontLetra, letra, altura,
          bordaMoldura, bordaMoldura - paredeLuz,
          espessuraInicial - frente
        );
        const wallMat = new THREE.MeshStandardMaterial({ color: '#93c5fd', metalness: 0.1, roughness: 0.4 });
        grp.add(new THREE.Mesh(withCreasedNormals(wallGeom, 30), wallMat));

        // Frente difusora sólida, no topo da parede.
        const frontGeom = buildMolduraGeometry(fontLetra, letra, altura, bordaMoldura, frente);
        frontGeom.translate(0, 0, espessuraInicial - frente);
        const frontMat = new THREE.MeshStandardMaterial({
          color: '#e0f2fe', metalness: 0.05, roughness: 0.2, transparent: true, opacity: 0.85,
        });
        grp.add(new THREE.Mesh(withCreasedNormals(frontGeom, 30), frontMat));
      }

      if (wantTraseira) {
        // Placa (offset borda_moldura) + lábio de encaixe (offset encolhido
        // parede_luz+folga) empilhado por cima — o lábio entra na cavidade do
        // corpo. Em montagem, fica atrás do corpo (z<=0, lábio encostado a z=0).
        const baseGeom = buildMolduraGeometry(fontLetra, letra, altura, bordaMoldura, espessuraTraseira);
        const lipGeom  = buildMolduraGeometry(fontLetra, letra, altura, bordaMoldura - (paredeLuz + folga), encaixeTraseira);
        lipGeom.translate(0, 0, espessuraTraseira);
        const trasGrp = new THREE.Group();
        const trasMat = new THREE.MeshStandardMaterial({ color: '#60a5fa', metalness: 0.1, roughness: 0.4 });
        trasGrp.add(new THREE.Mesh(withCreasedNormals(baseGeom, 30), trasMat));
        trasGrp.add(new THREE.Mesh(withCreasedNormals(lipGeom, 30), trasMat));

        // Furo do cabo (traseira) — só um marcador visual (não corta a peça
        // de facto no preview), para ajudar a avaliar a posição. Replica
        // translate([0,furo_altura,-0.5]) cylinder(...) do scad_template.
        if (furoPos === 'Traseira' && furoCabo > 0) {
          const furoH = espessuraTraseira + encaixeTraseira + 1;
          const furoGeom = new THREE.CylinderGeometry(furoCabo / 2, furoCabo / 2, furoH, 24);
          furoGeom.rotateX(Math.PI / 2); // eixo do cilindro do THREE é Y por omissão; scad usa Z
          const furoMesh = new THREE.Mesh(furoGeom, new THREE.MeshStandardMaterial({
            color: '#f97316', emissive: '#f97316', emissiveIntensity: 0.4, transparent: true, opacity: 0.6,
          }));
          furoMesh.position.set(furoPosX, furoAltura, -0.5 + furoH / 2);
          trasGrp.add(furoMesh);
        }

        if (montagem) trasGrp.position.z = -(espessuraTraseira + encaixeTraseira);
        grp.add(trasGrp);
      }

      // Furo do cabo (lateral, através da parede do corpo) — mesmo critério
      // de marcador visual; replica translate(...) rotate([-90,0,0]) cylinder(...).
      if (wantCorpo && furoPos === 'Lateral' && furoCabo > 0) {
        const furoH = altura * 0.65;
        const furoGeom = new THREE.CylinderGeometry(furoCabo / 2, furoCabo / 2, furoH, 24); // já no eixo Y
        const furoMesh = new THREE.Mesh(furoGeom, new THREE.MeshStandardMaterial({
          color: '#f97316', emissive: '#f97316', emissiveIntensity: 0.4, transparent: true, opacity: 0.6,
        }));
        furoMesh.position.set(furoPosX, furoAltura + furoH / 2, (espessuraInicial - frente) / 2);
        grp.add(furoMesh);
      }

      if (wantNome) {
        const nomeGeom = buildOffsetTextGeometry(fontNome, nome || 'Nome', tamanhoNome, espessuraNome, 0);
        // Centra o nome no seu próprio bounding box — replica halign="center",
        // valign="center" do silhueta_nome() no OpenSCAD (font.generateShapes()
        // não centra sozinho, ancora no ponto de origem/baseline do glifo).
        nomeGeom.computeBoundingBox();
        const nb = nomeGeom.boundingBox!;
        nomeGeom.translate(-(nb.max.x + nb.min.x) / 2, -(nb.max.y + nb.min.y) / 2, 0);
        // Fora de montagem (peça isolada, para o próprio STL) o nome fica
        // centrado na posição natural, sem rotação nem encaixe — só em
        // montagem é que se aplica rotação/posição (tal como o scad_template
        // só faz rotate()/translate() no ramo combinado, não dentro de
        // tampa_caixa()). Roda primeiro (à volta do próprio centro), só
        // depois posiciona — mesma ordem do nome_2d() no scad_template.
        if (montagem) {
          if (rotacaoNome) nomeGeom.rotateZ(THREE.MathUtils.degToRad(rotacaoNome));
          nomeGeom.translate(posicaoNomeX, posicaoNome, espessuraInicial - sobreposicao);
        }
        const nomeMat = new THREE.MeshStandardMaterial({ color: '#f3f3f0', metalness: 0.1, roughness: 0.35 });
        grp.add(new THREE.Mesh(withCreasedNormals(nomeGeom, 30), nomeMat));
      }

      centerGroupXY(grp);
      setGroup(grp);
    }).catch((err) => console.error('Erro ao carregar fontes (Caixa de Luz):', err));

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey, fontInicialPath, fontNomePath]);

  if (!group) return null;
  return <primitive object={group} />;
}

// ── Caixa paramétrica simples ──
function CaixaPreview({ params }: { params: Record<string, any> }) {
  const largura     = typeof params.largura     === 'number' ? params.largura     : 100;
  const comprimento = typeof params.comprimento === 'number' ? params.comprimento : 120;
  const altura      = typeof params.altura      === 'number' ? params.altura      : 60;

  return (
    <mesh castShadow receiveShadow>
      <boxGeometry args={[largura, altura, comprimento]} />
      <meshStandardMaterial color="#2563eb" metalness={0.25} roughness={0.45} />
    </mesh>
  );
}

// ── Esquadro de Montagem — replica scripts/insert_esquadro_montagem.sql:
// gabarito que veste a borda de chapas num canto (L), T ou cruz. Cada braço
// é um canal em U (chão sólido + paredes) — nos tipos T/Cruz o(s) par(es) de
// braços opostos são um FEIXE CONTÍNUO a atravessar o centro (é a mesma
// chapa a passar a direito), não dois braços separados. Retângulos sempre em
// sentido CCW (ver nota no fix do reforço diagonal — pftNonZero cancela
// sobreposições de sentido oposto em vez de somar).
function rectCCW(x0: number, y0: number, x1: number, y1: number): THREE.Vector2[] {
  return [new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y0), new THREE.Vector2(x1, y1), new THREE.Vector2(x0, y1)];
}

function EsquadroPreview({ params }: { params: Record<string, any> }) {
  const tipoJuncao     = typeof params.tipo_juncao === 'string' ? params.tipo_juncao : 'Canto';
  const espessuraChapa = typeof params.espessura_chapa === 'number' ? params.espessura_chapa : 15;
  const apoioChapa     = typeof params.apoio_chapa === 'number' ? params.apoio_chapa : 60;
  const profundidade   = typeof params.profundidade === 'number' ? params.profundidade : 20;
  const espessura      = typeof params.espessura === 'number' ? params.espessura : 5;
  const parede         = typeof params.parede === 'number' ? params.parede : 4;
  const folga          = typeof params.folga === 'number' ? params.folga : 0.3;

  const [group, setGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    const gap = espessuraChapa + folga;
    const largBraco = parede * 2 + gap;

    const armPaths: THREE.Vector2[][] = [];
    const slotPaths: THREE.Vector2[][] = [];

    if (tipoJuncao === 'Cruz') {
      armPaths.push(rectCCW(-apoioChapa, -largBraco / 2, apoioChapa, largBraco / 2));
      armPaths.push(rectCCW(-largBraco / 2, -apoioChapa, largBraco / 2, apoioChapa));
      slotPaths.push(rectCCW(-apoioChapa - 1, -gap / 2, apoioChapa + 1, gap / 2));
      slotPaths.push(rectCCW(-gap / 2, -apoioChapa - 1, gap / 2, apoioChapa + 1));
    } else if (tipoJuncao === 'T') {
      armPaths.push(rectCCW(-apoioChapa, -largBraco / 2, apoioChapa, largBraco / 2));
      armPaths.push(rectCCW(-largBraco / 2, 0, largBraco / 2, apoioChapa));
      // Ranhuras dos braços em coto abertas ATÉ ao centro (desde -gap/2, não
      // desde uma margem) — para a chapa do ramo poder tocar/encaixar na
      // chapa do través mesmo junto ao cruzamento, em vez de ficarem
      // separadas por um "web" sólido. O chão continua sólido por baixo.
      slotPaths.push(rectCCW(-apoioChapa - 1, -gap / 2, apoioChapa + 1, gap / 2));
      slotPaths.push(rectCCW(-gap / 2, -gap / 2, gap / 2, apoioChapa + 1));
    } else { // Canto
      armPaths.push(rectCCW(0, -largBraco / 2, apoioChapa, largBraco / 2));
      armPaths.push(rectCCW(-largBraco / 2, 0, largBraco / 2, apoioChapa));
      slotPaths.push(rectCCW(-gap / 2, -gap / 2, apoioChapa + 1, gap / 2));
      slotPaths.push(rectCCW(-gap / 2, -gap / 2, gap / 2, apoioChapa + 1));
    }

    // Pegada (footprint) sólida = união dos braços/feixes.
    const u = new ClipperLib.Clipper();
    u.AddPaths(armPaths.map(toClipperPath), ClipperLib.PolyType.ptSubject, true);
    const footTree = new ClipperLib.PolyTree();
    u.Execute(ClipperLib.ClipType.ctUnion, footTree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);

    // Chão sólido (fecha o canal por baixo, pára a chapa em Z).
    const floorGeom = extrudeFromExPolyTree(footTree, espessura);

    // Paredes do canal: pegada menos a ranhura, por cima do chão.
    const d = new ClipperLib.Clipper();
    d.AddPaths(ClipperLib.Clipper.PolyTreeToPaths(footTree), ClipperLib.PolyType.ptSubject, true);
    d.AddPaths(slotPaths.map(toClipperPath), ClipperLib.PolyType.ptClip, true);
    const wallTree = new ClipperLib.PolyTree();
    d.Execute(ClipperLib.ClipType.ctDifference, wallTree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    const wallHeight = Math.max(profundidade - espessura, 0.4);
    const wallGeom = extrudeFromExPolyTree(wallTree, wallHeight);
    wallGeom.translate(0, 0, espessura);

    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#c9915a', metalness: 0.1, roughness: 0.55 });
    grp.add(new THREE.Mesh(withCreasedNormals(floorGeom, 30), mat));
    grp.add(new THREE.Mesh(withCreasedNormals(wallGeom, 30), mat));
    centerGroupXY(grp);
    setGroup(grp);
  }, [tipoJuncao, espessuraChapa, apoioChapa, profundidade, espessura, parede, folga]);

  if (!group) return null;
  return <primitive object={group} />;
}

// ── Ambientador para o carro (ambientador = "carro") — ver lib/ambientadorCarro.ts ──
// Montado: corpo, tampa fechada (rodada -ROT) e clip na calha. O slider "Abrir" roda a tampa até à
// entrada da baioneta (0 → 0,5) e depois levanta-a (0,5 → 1) para se ver o sítio do algodão.
// Tampa regulável: o slider "Cheiro" roda o disco (1 = rasgos alinhados, 0 = fechados).
function AmbientadorPreview({ params, abrir, cheiro }: { params: Record<string, any>; abrir: number; cheiro: number }) {
  const comTexto = params.texto_tampa === 'Com texto';
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Luckiest Guy')] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    if (!comTexto) return;
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath, comTexto]);
  const fontPronta = comTexto ? font : null;
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!fontPronta, fontPath]);
  const { grupo, tampa, disco } = useMemo(() => {
    const pecas = construirAmbientador(params, fontPronta);
    const g = new THREE.Group(), dentro = new THREE.Group(), t = new THREE.Group(), d = new THREE.Group();
    const add = (alvo: THREE.Group, tri: number[], parte: keyof typeof CORES_AMBIENTADOR) => {
      const m = malhaDeTriangulos(tri, CORES_AMBIENTADOR[parte]); if (m) { m.userData.parte = parte; alvo.add(m); }
    };
    add(dentro, pecas.corpo, 'corpo'); add(dentro, pecas.clip, 'corpo');
    add(t, pecas.tampa, 'tampa'); add(t, pecas.texto, 'texto');
    add(d, pecas.disco, 'disco'); t.add(d);
    dentro.add(t);
    const caixa = new THREE.Box3().setFromObject(dentro);
    if (!caixa.isEmpty()) dentro.position.set(0, 0, -caixa.min.z);
    g.add(dentro);
    g.rotation.x = -Math.PI / 2;
    return { grupo: g, tampa: t, disco: d };
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  useEffect(() => {
    const rodar = Math.min(1, abrir / 0.5), subir = Math.max(0, (abrir - 0.5) / 0.5);
    tampa.rotation.z = -ROT_AMBIENTADOR * (1 - rodar) * Math.PI / 180;
    tampa.position.z = subir * 28;
  }, [tampa, abrir]);
  useEffect(() => { disco.rotation.z = -(1 - cheiro) * REG_FECHO * Math.PI / 180; }, [disco, cheiro]);
  // Sem AMS o texto fica gravado na tampa (mesma cor); com AMS sai na cor do texto.
  const semAms = /^sem/i.test(String(params.impressao ?? '').trim());
  useEffect(() => {
    grupo.traverse((o) => {
      const m = o as THREE.Mesh, parte = m.userData?.parte as keyof typeof CORES_AMBIENTADOR | undefined;
      if (!parte) return;
      const p = parte === 'texto' && semAms ? 'tampa' : parte;
      (m.material as THREE.MeshStandardMaterial).color.set(corDe(params[`cor_${p}`], CORES_AMBIENTADOR[p]));
    });
  }, [grupo, semAms, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Caixa empilhável com etiqueta (caixa = "empilhavel") — ver lib/caixaEmpilhavel.ts ──
// "Empilhar" mostra 1 a 3 caixas iguais encaixadas (as cópias não contam para a estimativa de custo).
function CaixaEmpilhavelPreview({ params, pilha }: { params: Record<string, any>; pilha: number }) {
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Open Sans')] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath]);
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!font, fontPath, pilha]);
  const { grupo, raio, meio } = useMemo(() => {
    const pecas = construirEmpilhavel(params, font), m = medidasEmpilhavel(params);
    const soEtiqueta = !pecas.corpo.length, n = soEtiqueta ? 1 : pilha;
    const dentro = new THREE.Group(), g = new THREE.Group();
    for (const parte of ['base', 'corpo', 'etiqueta', 'texto'] as const) {
      const malha = malhaDeTriangulos(pecas[parte], CORES_EMPILHAVEL[parte]);
      if (!malha) continue;
      for (let k = 0; k < n; k++) {
        const o = k === 0 ? malha : new THREE.Mesh(malha.geometry, malha.material);
        o.userData = { parte, semEstimativa: k > 0 };
        o.position.z = k * m.passo;
        dentro.add(o);
      }
    }
    const cx = new THREE.Box3().setFromObject(dentro), c = cx.getCenter(new THREE.Vector3()), t = cx.getSize(new THREE.Vector3());
    dentro.position.set(-c.x, -c.y, -cx.min.z);   // pousada na grelha
    g.add(dentro);
    g.rotation.x = -Math.PI / 2;
    return { grupo: g, raio: Math.max(30, t.length() / 2), meio: t.z / 2 };
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  useEffect(() => {
    grupo.traverse((o) => {
      const parte = o.userData?.parte as keyof typeof CORES_EMPILHAVEL | undefined;
      if (parte) ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).color.set(corDe(params[`cor_${parte}`], CORES_EMPILHAVEL[parte]));
    });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  // câmara: afasta/aproxima quando o tamanho muda muito
  const { camera, controls } = useThree() as any;
  const passoCam = Math.round(raio / 15), alvo = Math.round(meio);
  useEffect(() => {
    const v = camera.position.clone(); v.y -= controls?.target?.y ?? 0; if (v.lengthSq() < 1e-6) v.set(-0.6, 0.7, 1);
    camera.position.copy(v.normalize().multiplyScalar(raio * 2.9)); camera.position.y += alvo; camera.updateProjectionMatrix();
    controls?.target?.set(0, alvo, 0); controls?.update?.();
  }, [passoCam, alvo, camera, controls]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Suporte para comando com nick (apoio = "comando") — ver lib/suporteComando.ts ──
function SuporteComandoPreview({ params }: { params: Record<string, any> }) {
  const fontPath = ETIQUETA_FONT_MAP[String(params.fonte || 'Open Sans')] ?? ETIQUETA_FONT_MAP['Open Sans'];
  const [font, setFont] = useState<Font | null>(null);
  useEffect(() => {
    let cancelado = false;
    carregarFont(fontPath).then((f) => { if (!cancelado) setFont(f); }).catch(() => {});
    return () => { cancelado = true; };
  }, [fontPath]);
  const geomKey = JSON.stringify([Object.entries(params).filter(([k]) => !k.startsWith('cor_')), !!font, fontPath]);
  const { grupo, raio, meio } = useMemo(() => {
    const pecas = construirSuporteComando(params, font);
    const dentro = new THREE.Group(), g = new THREE.Group();
    for (const parte of ['suporte', 'placa', 'nick'] as const) {
      const malha = malhaDeTriangulos(pecas[parte], CORES_COMANDO[parte]);
      if (malha) { malha.userData = { parte }; dentro.add(malha); }
    }
    const cx = new THREE.Box3().setFromObject(dentro), c = cx.getCenter(new THREE.Vector3()), t = cx.getSize(new THREE.Vector3());
    dentro.position.set(-c.x, -c.y, -cx.min.z);   // pousado na grelha
    g.add(dentro);
    g.rotation.x = -Math.PI / 2;
    return { grupo: g, raio: Math.max(30, t.length() / 2), meio: t.z / 2 };
  }, [geomKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  useEffect(() => {
    grupo.traverse((o) => {
      const parte = o.userData?.parte as keyof typeof CORES_COMANDO | undefined;
      if (parte) ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).color.set(corDe(params[`cor_${parte}`], CORES_COMANDO[parte]));
    });
  }, [grupo, chaveCores(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  // câmara: aproxima quando se mostra só a placa
  const { camera, controls } = useThree() as any;
  const passoCam = Math.round(raio / 15), alvo = Math.round(meio);
  useEffect(() => {
    const v = camera.position.clone(); v.y -= controls?.target?.y ?? 0; if (v.lengthSq() < 1e-6) v.set(0.6, 0.6, 1);
    camera.position.copy(v.normalize().multiplyScalar(raio * 2.9)); camera.position.y += alvo; camera.updateProjectionMatrix();
    controls?.target?.set(0, alvo, 0); controls?.update?.();
  }, [passoCam, alvo, camera, controls]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Rodas dentadas (roda = "dentada") — ver lib/rodasDentadas.js (as mesmas malhas do STL) ──
// As peças aparecem montadas; "Rodar" anima o conjunto com montagem(t). A câmara afasta-se conforme o tamanho.
type Rodas = ReturnType<typeof gerarRodas>;
function RodaDentadaPreview({ rodas, cor, rodar }: { rodas: Rodas; cor: string; rodar: boolean }) {
  const { grupo, malhas, raio } = useMemo(() => {
    const g = new THREE.Group(), pai = new THREE.Group();
    const modelos = rodas.pecas.map((q: any, i: number) => {
      const m = malhaDeTriangulos(q.tri, COR_RODA)!;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (q.material === 'transparente') { mat.transparent = true; mat.opacity = 0.42; mat.roughness = 0.12; mat.side = THREE.DoubleSide; mat.depthWrite = false; }
      m.userData.material = q.material; m.userData.tom = i;
      return m;
    });
    const malhas = rodas.montagem(0).map(({ peca, M }: any) => {
      const m = modelos[peca].clone(); m.matrixAutoUpdate = false; m.matrix.fromArray(M); g.add(m); return m as THREE.Mesh;
    });
    const [x, y] = rodas.centro; g.position.set(-x, -y, 0);
    pai.add(g); pai.rotation.x = -Math.PI / 2; pai.updateMatrixWorld(true);
    pai.position.y = 0.05 - new THREE.Box3().setFromObject(pai).min.y;   // pousado na grelha
    return { grupo: pai, malhas, raio: rodas.raio };
  }, [rodas]);
  useEffect(() => () => libertarGrupo(grupo), [grupo]);
  const t = useRef(0);
  const colocar = (v: number) => rodas.montagem(v).forEach(({ M }: any, i: number) => { malhas[i].matrix.fromArray(M); malhas[i].matrixWorldNeedsUpdate = true; });
  useFrame((_, dt) => { if (rodar && rodas.anima) { t.current += Math.min(dt, 0.1) * 0.6; colocar(t.current); } });
  useEffect(() => { if (!rodar) { t.current = 0; colocar(0); } }, [rodar, malhas]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // nos conjuntos, cada peça leva um tom da cor escolhida para se distinguirem (só na pré-visualização)
    const luz = new THREE.Color(cor).getHSL({ h: 0, s: 0, l: 0 }).l, outra = new THREE.Color(luz > 0.6 ? '#1f2937' : '#ffffff');
    for (const m of malhas) {
      const c = (m.material as THREE.MeshStandardMaterial).color, { material, tom } = m.userData;
      if (material) c.set(material === 'borracha' ? '#27272a' : '#e8f4fb'); else c.set(cor).lerp(outra, [0, 0.45, 0.2, 0.7][tom] ?? 0);
    }
  }, [malhas, cor]);
  const { camera, controls } = useThree() as any;
  useEffect(() => {
    const d = raio * 3.2 + 30;
    const v = camera.position.clone(); if (v.lengthSq() < 1e-6) v.set(1, 1, 1);
    v.normalize().multiplyScalar(d); camera.position.copy(v); camera.near = Math.max(0.05, d / 200); camera.far = d * 20; camera.updateProjectionMatrix();
    controls?.target?.set(0, 0, 0); controls?.update?.();
  }, [Math.round(raio), camera, controls]); // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={grupo} />;
}

// ── Componente principal ──
export default function Preview3D({ params, stlFilePath, coresPatamares, pecasCaixaLuz, estimativaCusto }: Preview3DProps) {
  const [dadosEst, setDadosEst] = useState<DadosEstimativa>(null);
  const isPetTag    = !!stlFilePath;
  // Iluminárias (abajur torcido / candeeiro perfurado) — ver IluminariaPreview.tsx
  const isIluminaria = !isPetTag && geradorIluminaria(params) !== null;
  const [luzAcesa, setLuzAcesa] = useState(true);
  const [dobra, setDobra] = useState(0.7);   // caixa dobrável: 0 = plana, 1 = fechada
  const [virado, setVirado] = useState(false);   // porta-chaves frente e verso: mostrar o verso por cima
  const [abrir, setAbrir] = useState(0);     // porta-chaves suporte: 0 = fechado, 1 = aberto (aba no batente)
  const [cheiro, setCheiro] = useState(1);   // ambientador com tampa regulável: 1 = máximo, 0 = fechado
  const [rodar, setRodar] = useState(true);  // rodas dentadas: animar o par
  const [exemploBordado, setExemploBordado] = useState(true);   // ponto cruz: mostrar um bordado de exemplo
  const [infoBordado, setInfoBordado] = useState('');
  const [pilha, setPilha] = useState(1);     // caixa empilhável: quantas caixas mostrar
  const isNameKey   = !isPetTag && typeof params.Text === 'string' && typeof params.Font_name === 'string';
  // Tem de vir ANTES de isLetraNome: o schema da caixa de luz partilha quase
  // todos os nomes de parâmetros com "Letras Decorativas" (letra, nome,
  // fonte_inicial, fonte_nome, altura, tamanho_nome, espessura_inicial,
  // espessura_nome, sobreposicao, posicao_nome) — só borda_moldura/parede_luz
  // são exclusivos da caixa de luz, por isso são o critério de deteção.
  const isCaixaLuz = !isPetTag && !isNameKey
    && typeof params.letra === 'string'
    && params.borda_moldura !== undefined && params.espessura_inicial !== undefined;
  const isLetraNome = !isPetTag && !isNameKey && !isCaixaLuz
    && typeof params.letra === 'string' && typeof params.nome === 'string'
    && typeof params.fonte_inicial === 'string';
  const isPatamares = !isPetTag && !isNameKey && !isLetraNome && !isCaixaLuz
    && typeof params.nome === 'string' && typeof params.fonte === 'string'
    && params.offset_cor1 !== undefined;
  // "tipo_juncao" + "espessura_chapa" são exclusivos do Esquadro de Montagem.
  const isEsquadro = !isPetTag && !isNameKey && !isLetraNome && !isCaixaLuz && !isPatamares
    && typeof params.tipo_juncao === 'string' && typeof params.espessura_chapa === 'number';
  // Etiqueta de mochila (nome + linha2 + verso + fonte + fontSize) — ver lib/etiquetaMochila.ts.
  const isEtiqueta = !isPetTag && !isNameKey && !isLetraNome && !isCaixaLuz && !isPatamares && !isEsquadro
    && isEtiquetaMochila(params);
  // Caixa PCB (pcb_w/pcb_l/pcb_h + hinge_type) — ver lib/caixaPcb.ts.
  const isCaixaPcbModelo = !isPetTag && !isNameKey && !isLetraNome && !isCaixaLuz && !isPatamares && !isEsquadro && !isEtiqueta
    && isCaixaPcb(params);
  // Base para copos, suporte e nome flexível (ver lib/baseCopos.ts, lib/suporteBases.ts, lib/nomeFlexivel.ts)
  // Suporte de telemóvel para debaixo do monitor: parâmetro escondido suporte = "telemovel_monitor";
  // secretária / dock / desmontável: suporte = "secretaria_personalizado", ... (lib/suportesTelemovelExtra.ts)
  // duas peças com encaixe: suporte = "telemovel_encaixe" (lib/suporteEncaixe.ts)
  const isTelemovelModelo = !isPetTag && !isNameKey && !isLetraNome && !isCaixaLuz && !isPatamares && !isEsquadro && !isEtiqueta && !isCaixaPcbModelo
    && (isSuporteTelemovel(params) || !!modeloSuporteExtra(params) || isSuporteEncaixe(params));
  // Porta-chaves suporte de telemóvel e marcadores de copo: parâmetros escondidos porta_chaves / marcador
  const isPortaChavesModelo = isPortaChavesSuporte(params);
  // Porta-chaves com imagem e texto / camisola: porta_chaves = "imagem_texto" / "camisola" (lib/portaChavesExtra.ts)
  const modeloPCExtra = isPortaChavesModelo ? null : modeloPortaChavesExtra(params);
  const isPortaChavesExtra = !!modeloPCExtra;
  const isMarcadoresModelo = !isPortaChavesModelo && !isPortaChavesExtra && (isMarcadoresCopo(params) || !!modeloMarcadorExtra(params));
  // Ambientador para o carro: parâmetro escondido ambientador = "carro" (lib/ambientadorCarro.ts)
  const isAmbientadorModelo = !isPetTag && isAmbientadorCarro(params);
  // Rodas dentadas: parâmetro escondido roda = "dentada" (lib/rodasDentadas.js)
  const isRodaModelo = !isPetTag && isRodaDentada(params);
  const geomRoda = isRodaModelo ? JSON.stringify(Object.entries(params).filter(([k]) => !k.startsWith('cor_'))) : '';
  const rodas = useMemo(() => (geomRoda ? gerarRodas(params) : null), [geomRoda]); // eslint-disable-line react-hooks/exhaustive-deps
  // Caixa empilhável: parâmetro escondido caixa = "empilhavel" (lib/caixaEmpilhavel.ts)
  const isEmpilhavelModelo = !isPetTag && isCaixaEmpilhavel(params);
  // Suporte para comando: parâmetro escondido apoio = "comando" (lib/suporteComando.ts)
  const isComandoModelo = !isPetTag && isSuporteComando(params);
  // Ponto cruz e contas com letras: parâmetro escondido peca_pp3d (lib/bordadoContas.js)
  const modeloBordado = isPetTag ? null : (geradorBordado(params) as string | null);
  const isBordadoModelo = !!modeloBordado, isContasModelo = modeloBordado === 'contas-letras' || modeloBordado === 'candeeiro-modular';
  const isCandeeiroContas = modeloBordado === 'candeeiro-modular' || isContasModelo && String(params.usar ?? 'Candeeiro').startsWith('Candeeiro');
  const outroModelo = isComandoModelo || isBordadoModelo || isEmpilhavelModelo || isRodaModelo || isAmbientadorModelo || isPetTag || isNameKey || isLetraNome || isCaixaLuz || isPatamares || isEsquadro || isEtiqueta || isCaixaPcbModelo || isTelemovelModelo || isPortaChavesModelo || isPortaChavesExtra || isMarcadoresModelo;
  const isBaseCoposModelo = !outroModelo && isBaseCopos(params);
  const isSuporteModelo   = !outroModelo && !isBaseCoposModelo && isSuporteBases(params);
  const isNomeFlexModelo  = !outroModelo && !isBaseCoposModelo && !isSuporteModelo && isNomeFlexivel(params);
  const isDecoModelo      = !outroModelo && !isBaseCoposModelo && !isSuporteModelo && !isNomeFlexModelo && isDecoracao(params);
  const isArvoreModelo    = !outroModelo && !isBaseCoposModelo && !isSuporteModelo && !isNomeFlexModelo && !isDecoModelo && isArvoreNatal(params);
  const isEnfeiteModelo   = !outroModelo && !isBaseCoposModelo && !isSuporteModelo && !isNomeFlexModelo && !isDecoModelo && !isArvoreModelo && isEnfeiteNatal(params);
  const isDobravelModelo  = !outroModelo && !isBaseCoposModelo && !isSuporteModelo && !isNomeFlexModelo && !isDecoModelo && !isArvoreModelo && !isEnfeiteModelo && isCaixaDobravel(params);
  // Decoração de Natal (parâmetro escondido deco = rena, anjo, ... — ver lib/natalDeco.ts): câmara como a decoração
  const isNatalDecoModelo = !outroModelo && !isBaseCoposModelo && !isSuporteModelo && !isNomeFlexModelo && !isDecoModelo && !isArvoreModelo && !isEnfeiteModelo && !isDobravelModelo && isNatalDeco(params);
  // A peça do nome sozinha ("tampa" no schema — ver nota em CaixaLuzPreview) é
  // bem mais pequena do que o corpo/traseira da letra (até 250mm) — precisa de
  // câmara/zoom próprios. Só se aplica quando é a ÚNICA peça mostrada (numa
  // montagem, o corpo domina a escala).
  const caixaLuzPecas = pecasCaixaLuz && pecasCaixaLuz.length > 0 ? pecasCaixaLuz : [String(params.modo || 'corpo')];
  const isCaixaLuzNome = isCaixaLuz && caixaLuzPecas.length === 1 && caixaLuzPecas[0] === 'tampa';
  const showText  = params.mostrar_texto !== false;

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <Canvas
        camera={{
          position: isComandoModelo ? [130, 130, 220] : isBordadoModelo ? [40, 220, 180] : isEmpilhavelModelo ? [-130, 170, 220] : isRodaModelo ? [60, 70, 90] : isAmbientadorModelo ? [55, 75, 95] : isPortaChavesModelo ? [70, 75, 85] : isPortaChavesExtra ? [0, 85, 75] : isMarcadoresModelo ? [0, 190, 120] : isIluminaria ? [230, 200, 230] : isTelemovelModelo ? [210, 120, 190] : (isDecoModelo || isArvoreModelo || isNatalDecoModelo) ? [0, 170, 300] : isPetTag ? [0, -60, 50] : isEnfeiteModelo ? [0, -100, 170] : isDobravelModelo ? [0, -260, 220] : isEtiqueta ? [0, -70, 90] : isBaseCoposModelo ? [0, -95, 120] : isSuporteModelo ? [0, -150, 120] : isNomeFlexModelo ? [0, -150, 150] : (isNameKey || isPatamares) ? [0, -60, 120] : isLetraNome ? [0, -220, 160] : isCaixaLuzNome ? [0, -60, 60] : isCaixaLuz ? [0, -280, 240] : isEsquadro ? [180, 140, 180] : [120, 90, 120],
          fov: 45,
          near: 0.1,
          far: 2500,
        }}
        dpr={[1, 2]}
        gl={{ antialias: true, preserveDrawingBuffer: true }}
        style={{ width: '100%', height: '100%' }}
      >
        <Suspense fallback={null}>
          <color attach="background" args={['#050505']} />
          <Environment preset="warehouse" />

          <ambientLight intensity={0.5} />
          <directionalLight position={[50, 50, 80]}   intensity={1.2} castShadow />
          <directionalLight position={[-50, -30, 40]} intensity={0.5} />

          <Grid
            args={[500, 500]}
            cellSize={isPetTag ? 5 : 20}
            cellThickness={0.6}
            sectionSize={isPetTag ? 25 : 100}
            sectionThickness={1}
            fadeDistance={isPetTag ? 200 : 600}
            fadeStrength={1}
            sectionColor="#1f2937"
            cellColor="#0b0f14"
          />

          {isComandoModelo ? (
            <SuporteComandoPreview params={params} />
          ) : isBordadoModelo ? (
            <BordadoContasPreview params={params} exemplo={exemploBordado && !isContasModelo} luzAcesa={luzAcesa && isCandeeiroContas} onInfo={setInfoBordado} />
          ) : isEmpilhavelModelo ? (
            <CaixaEmpilhavelPreview params={params} pilha={pilha} />
          ) : isRodaModelo ? (
            <RodaDentadaPreview rodas={rodas!} cor={corDe(params.cor_roda, COR_RODA)} rodar={rodar} />
          ) : isAmbientadorModelo ? (
            <AmbientadorPreview params={params} abrir={abrir} cheiro={cheiro} />
          ) : isPortaChavesModelo ? (
            <PortaChavesSuportePreview params={params} abrir={abrir} />
          ) : isPortaChavesExtra ? (
            modeloPCExtra === 'camisola' ? <PortaChavesCamisolaPreview params={params} /> :
            modeloPCExtra === 'frente_verso' ? <PortaChavesFrenteVersoPreview params={params} virado={virado} /> : <PortaChavesImagemTextoPreview params={params} />
          ) : isMarcadoresModelo ? (
            modeloMarcadorExtra(params) === 'foto' ? <MarcadorFotoPreview params={params} /> :
            modeloMarcadorExtra(params) ? <MarcadoresExtraPreview params={params} /> : <MarcadoresCopoPreview params={params} />
          ) : isIluminaria ? (
            <IluminariaPreview params={params} luzAcesa={luzAcesa} />
          ) : isPetTag ? (
            <PetTagModel
              stlFilePath={stlFilePath!}
              params={params}
              showText={showText}
            />
          ) : isNameKey ? (
            <NameKeyPreview params={params} />
          ) : isLetraNome ? (
            <LetraNomePreview params={params} />
          ) : isPatamares ? (
            <PatamaresKeyPreview params={params} colors={coresPatamares} />
          ) : isCaixaLuz ? (
            <CaixaLuzPreview params={params} pecas={pecasCaixaLuz} />
          ) : isEsquadro ? (
            <EsquadroPreview params={params} />
          ) : isEtiqueta ? (
            <EtiquetaMochilaPreview params={params} />
          ) : isCaixaPcbModelo ? (
            <CaixaPcbPreview params={params} />
          ) : isTelemovelModelo ? (
            isSuporteEncaixe(params) ? <SuporteEncaixePreview params={params} /> : modeloSuporteExtra(params) ? <SuporteExtraPreview params={params} /> : <SuporteTelemovelPreview params={params} />
          ) : isBaseCoposModelo ? (
            <BaseCoposPreview params={params} />
          ) : isSuporteModelo ? (
            <SuporteBasesPreview params={params} />
          ) : isNomeFlexModelo ? (
            <NomeFlexivelPreview params={params} />
          ) : isDecoModelo ? (
            <DecoracaoPreview params={params} />
          ) : isArvoreModelo ? (
            <ArvoreNatalPreview params={params} />
          ) : isEnfeiteModelo ? (
            <EnfeiteNatalPreview params={params} />
          ) : isDobravelModelo ? (
            <CaixaDobravelPreview params={params} dobra={dobra} />
          ) : isNatalDecoModelo ? (
            <NatalDecoPreview params={params} />
          ) : (
            <CaixaPreview params={params} />
          )}

          {estimativaCusto && <EstimadorCena onDados={setDadosEst} />}

          <OrbitControls
            makeDefault
            enablePan={false}
            target={isIluminaria ? [0, 80, 0] : isTelemovelModelo ? [0, 60, 0] : (isDecoModelo || isNatalDecoModelo) ? [0, 50, 0] : isArvoreModelo ? [0, 70, 0] : undefined}
            minDistance={isComandoModelo ? 40 : isBordadoModelo ? 30 : isEmpilhavelModelo ? 40 : isRodaModelo ? 8 : isAmbientadorModelo ? 40 : (isPortaChavesModelo || isPortaChavesExtra) ? 30 : isMarcadoresModelo ? 60 : (isDecoModelo || isArvoreModelo || isNatalDecoModelo) ? 60 : isPetTag ? 20 : (isEtiqueta || isEnfeiteModelo) ? 40 : isCaixaPcbModelo ? 40 : isLetraNome ? 100 : isCaixaLuzNome ? 30 : isCaixaLuz ? 160 : isEsquadro ? 60 : 80}
            maxDistance={isComandoModelo ? 900 : isBordadoModelo ? 2000 : isEmpilhavelModelo ? 1500 : isRodaModelo ? 2000 : isAmbientadorModelo ? 300 : (isPortaChavesModelo || isPortaChavesExtra) ? 260 : isMarcadoresModelo ? 500 : (isDecoModelo || isArvoreModelo || isNatalDecoModelo) ? 900 : isPetTag ? 200 : (isEtiqueta || isEnfeiteModelo) ? 300 : isCaixaPcbModelo ? 900 : isLetraNome ? 500 : isCaixaLuzNome ? 300 : isCaixaLuz ? 850 : isEsquadro ? 700 : 400}
            maxPolarAngle={isEsquadro ? Math.PI : Math.PI / 2.1}
          />
        </Suspense>
      </Canvas>
      {estimativaCusto && <CartaoEstimativa dados={dadosEst} nome={estimativaCusto.nome} />}
      {modeloPCExtra === 'frente_verso' && (
        <button type="button" onClick={() => setVirado((v) => !v)}
          style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: 64, padding: '8px 16px', background: 'rgba(15,23,42,0.85)', color: '#e2e8f0', fontSize: 13, fontWeight: 700, borderRadius: 10, border: '1px solid rgba(148,163,184,0.35)', cursor: 'pointer' }}>
          🔄 {virado ? 'Ver a frente' : 'Ver o verso'}
        </button>
      )}
      {isPortaChavesModelo && (
        <div style={{ position: 'absolute', left: 12, right: 12, bottom: 64, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'rgba(15,23,42,0.8)', borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)' }}>
          <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>📱 Abrir</span>
          <input type="range" min={0} max={100} value={Math.round(abrir * 100)} onChange={(e) => setAbrir(Number(e.target.value) / 100)} style={{ flex: 1 }} aria-label="Abrir o suporte" />
          <span style={{ fontSize: 12, color: '#94a3b8', width: 70, textAlign: 'right' }}>{abrir <= 0.001 ? 'fechado' : abrir >= 0.999 ? 'aberto' : `${Math.round(abrir * 100)}%`}</span>
        </div>
      )}
      {isBordadoModelo && (
        <div style={{ position: 'absolute', left: 12, right: 12, bottom: 64, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'rgba(15,23,42,0.8)', borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)' }}>
          <span style={{ fontSize: 12, color: '#cbd5e1', flex: 1 }}>{modeloBordado === 'candeeiro-modular' ? '💡' : isContasModelo ? '🔤' : '🧵'} {infoBordado}</span>
          {(!isContasModelo || isCandeeiroContas) && (
            <button type="button" onClick={() => (isContasModelo ? setLuzAcesa((v) => !v) : setExemploBordado((v) => !v))}
              style={{ padding: '5px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(15,23,42,0.85)', color: '#e2e8f0', whiteSpace: 'nowrap' }}>
              {isContasModelo ? (luzAcesa ? '🌙 Apagar a luz' : '💡 Acender a luz') : exemploBordado ? 'Esconder o bordado de exemplo' : 'Ver um bordado de exemplo'}
            </button>
          )}
        </div>
      )}
      {isEmpilhavelModelo && params.gerar !== 'Só a etiqueta' && (
        <div style={{ position: 'absolute', left: 12, right: 12, bottom: 64, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: 'rgba(15,23,42,0.8)', borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)' }}>
          <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 700, flex: 1 }}>📦 Empilhar · {(medidasEmpilhavel(params).H + (pilha - 1) * medidasEmpilhavel(params).passo).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} mm de altura</span>
          {[1, 2, 3].map((n) => (
            <button key={n} type="button" onClick={() => setPilha(n)} aria-pressed={pilha === n} aria-label={`Mostrar ${n} ${n === 1 ? 'caixa' : 'caixas'}`}
              style={{ padding: '5px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', color: '#e2e8f0', border: `1px solid ${pilha === n ? '#60a5fa' : 'rgba(148,163,184,0.35)'}`, background: pilha === n ? 'rgba(59,130,246,0.35)' : 'rgba(15,23,42,0.85)' }}>
              {n}
            </button>
          ))}
        </div>
      )}
      {rodas && (
        <div style={{ position: 'absolute', left: 12, right: 12, bottom: 64, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'rgba(15,23,42,0.8)', borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)' }}>
          <span style={{ fontSize: 12, color: '#cbd5e1', flex: 1 }}>⚙️ {rodas.medidas.join(' · ')}{rodas.avisos.map((a: string) => <span key={a} style={{ display: 'block', color: '#fbbf24', marginTop: 3 }}>⚠️ {a}</span>)}</span>
          {rodas.anima && (
            <button type="button" onClick={() => setRodar((v) => !v)} style={{ padding: '5px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(15,23,42,0.85)', color: '#e2e8f0', whiteSpace: 'nowrap' }}>
              {rodar ? '⏸ Parar' : '▶ Rodar'}
            </button>
          )}
        </div>
      )}
      {isAmbientadorModelo && (
        <div style={{ position: 'absolute', left: 12, right: 12, bottom: 64, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'rgba(15,23,42,0.8)', borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)' }}>
          <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>🌸 Abrir</span>
          <input type="range" min={0} max={100} value={Math.round(abrir * 100)} onChange={(e) => setAbrir(Number(e.target.value) / 100)} style={{ flex: 1 }} aria-label="Abrir a tampa do ambientador" />
          <span style={{ fontSize: 12, color: '#94a3b8', width: 70, textAlign: 'right' }}>{abrir <= 0.001 ? 'fechado' : abrir >= 0.999 ? 'aberto' : abrir <= 0.5 ? 'a rodar' : 'a tirar'}</span>
        </div>
      )}
      {isAmbientadorModelo && params.regulador === 'Tampa regulável' && (
        <div style={{ position: 'absolute', left: 12, right: 12, bottom: 112, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'rgba(15,23,42,0.8)', borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)' }}>
          <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>💨 Cheiro</span>
          <input type="range" min={0} max={100} value={Math.round(cheiro * 100)} onChange={(e) => setCheiro(Number(e.target.value) / 100)} style={{ flex: 1 }} aria-label="Regular a intensidade do cheiro" />
          <span style={{ fontSize: 12, color: '#94a3b8', width: 70, textAlign: 'right' }}>{cheiro <= 0.02 ? 'fechado' : cheiro >= 0.98 ? 'máximo' : `${Math.round(cheiro * 100)}%`}</span>
        </div>
      )}
      {isDobravelModelo && (
        <div style={{ position: 'absolute', left: 12, right: 12, bottom: 64, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'rgba(15,23,42,0.8)', borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)' }}>
          <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>📦 Dobrar</span>
          <input type="range" min={0} max={100} value={Math.round(dobra * 100)} onChange={(e) => setDobra(Number(e.target.value) / 100)} style={{ flex: 1 }} aria-label="Dobrar a caixa" />
          <span style={{ fontSize: 12, color: '#94a3b8', width: 70, textAlign: 'right' }}>{dobra <= 0.001 ? 'plana' : dobra >= 0.999 ? 'fechada' : `${Math.round(dobra * 100)}%`}</span>
        </div>
      )}
      {isIluminaria && (
        <div style={{ position: 'absolute', top: 10, left: 10, display: 'flex', gap: 6 }}>
          {[true, false].map(v => (
            <button key={String(v)} type="button" onClick={() => setLuzAcesa(v)} style={{
              padding: '5px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
              border: `1px solid ${luzAcesa === v ? '#f59e0b' : 'rgba(255,255,255,0.15)'}`,
              background: luzAcesa === v ? 'rgba(245,158,11,0.18)' : 'rgba(15,23,42,0.7)',
              color: luzAcesa === v ? '#fbbf24' : '#94a3b8',
            }}>
              {v ? '💡 Luz acesa' : '🌙 Luz apagada'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
