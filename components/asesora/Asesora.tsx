"use client";
// La asesora. Un contenedor mueve y gira el cuerpo según la máquina de estados (centro ⇄ lateral,
// torso hacia el catálogo); dentro va el cuerpo: el placeholder geométrico o un .glb con animaciones.
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { easing } from "maath";
import * as THREE from "three";
import { useAsesora, type EstadoVoz } from "@/lib/asesora/maquina";
import { APERTURA, REDONDEZ, boca } from "@/lib/asesora/visemas";
import { Halo } from "./Halo";
import { CAMARA, GIRO_TORSO, SUAVIDAD, posAsesora, posTarjeta } from "./disposicion";

/** Lo que el cuerpo necesita saber en cada cuadro (se lee en useFrame, sin re-render). */
export type Pose = {
  voz: EstadoVoz;
  catalogo: boolean;
  /** punto del mundo al que señala (tarjeta en foco) o null */
  señalar: THREE.Vector3 | null;
  /** cuándo cambió el foco (s), para mirar la tarjeta un momento y volver a mirar al cliente */
  focoDesde: number;
};

const reducido = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function Asesora({ glb }: { glb?: string }) {
  const voz = useAsesora((s) => s.voz);
  const vista = useAsesora((s) => s.vista);
  const { viewport, camera } = useThree();
  const { width: ancho, height: alto } = viewport.getCurrentViewport(camera, new THREE.Vector3(0, CAMARA.mira, 0));
  const raiz = useRef<THREE.Group>(null);
  const pose = useRef<Pose>({ voz, catalogo: false, señalar: null, focoDesde: 0 });

  const indiceFoco = vista.foco ? vista.visibles.indexOf(vista.foco) : -1;
  useEffect(() => {
    pose.current.voz = voz;
    pose.current.catalogo = vista.abierto;
    pose.current.señalar = indiceFoco >= 0 ? new THREE.Vector3(...posTarjeta(ancho, alto, indiceFoco)) : null;
  }, [voz, vista.abierto, indiceFoco, ancho, alto]);
  useEffect(() => {
    pose.current.focoDesde = performance.now() / 1000;
  }, [vista.foco]);

  const destino = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const g = raiz.current;
    if (!g) return;
    const lento = reducido() ? 0.05 : SUAVIDAD;
    destino.set(...posAsesora(ancho, vista.abierto));
    easing.damp3(g.position, destino, lento, dt);
    // el torso se abre hacia las tarjetas; la cabeza compensa dentro del cuerpo para mirar al cliente
    easing.dampAngle(g.rotation, "y", vista.abierto ? GIRO_TORSO : 0, lento, dt);
  });

  return (
    <group ref={raiz}>
      <Halo />
      {glb ? <CuerpoGLB url={glb} pose={pose} /> : <CuerpoPlaceholder pose={pose} />}
    </group>
  );
}

// ------------------------------------------------------------------ placeholder geométrico

const PIEL = "#e8c4a8";
const UNIFORME = "#2f3e4e";
const CAMISA = "#f3efe8";
const PANTALON = "#3a3a40";
const PELO = "#3b2a22";

function CuerpoPlaceholder({ pose }: { pose: MutableRefObject<Pose> }) {
  const torso = useRef<THREE.Group>(null);
  const cabeza = useRef<THREE.Group>(null);
  const brazoIzq = useRef<THREE.Group>(null); // izquierdo de ella = derecha de la pantalla: señala
  const antebrazoIzq = useRef<THREE.Group>(null);
  const brazoDer = useRef<THREE.Group>(null);
  const antebrazoDer = useRef<THREE.Group>(null);
  const ojos = useRef<THREE.Group>(null);
  const bocaRef = useRef<THREE.Mesh>(null);
  const local = useMemo(() => new THREE.Vector3(), []);
  const parpadeo = useRef({ proximo: 2, hasta: 0 });

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const ahora = performance.now() / 1000;
    const p = pose.current;
    const hablando = p.voz === "HABLANDO";

    // respiración y peso: nunca estática (una figura quieta parece congelada, no "en espera")
    if (torso.current) {
      torso.current.scale.y = 1 + Math.sin(t * 1.6) * 0.008;
      const inclinacion = p.voz === "ESCUCHANDO" ? 0.06 : p.voz === "PROCESANDO" ? -0.02 : 0;
      easing.dampAngle(torso.current.rotation, "x", inclinacion, 0.3, dt);
      torso.current.rotation.z = Math.sin(t * 0.5) * 0.012;
    }

    // cabeza: mira al cliente (compensa el giro del torso); mira la tarjeta 1,2 s cuando cambia el foco
    if (cabeza.current && torso.current) {
      const mirandoTarjeta = p.señalar && hablando && ahora - p.focoDesde < 1.2;
      const yaw = mirandoTarjeta ? 0.25 : p.catalogo ? -GIRO_TORSO * 0.8 : 0;
      const ladeo = p.voz === "ESCUCHANDO" ? 0.1 : 0;
      const asiente = hablando ? Math.sin(t * 5.2) * 0.025 * (0.4 + boca.volumen) : 0;
      const arriba = p.voz === "PROCESANDO" ? -0.08 : 0;
      easing.dampAngle(cabeza.current.rotation, "y", yaw, 0.18, dt);
      easing.dampAngle(cabeza.current.rotation, "z", ladeo, 0.3, dt);
      easing.dampAngle(cabeza.current.rotation, "x", arriba + asiente, 0.12, dt);
    }

    // parpadeo cada 2–5 s
    if (ojos.current) {
      const b = parpadeo.current;
      if (t > b.proximo) {
        b.hasta = t + 0.12;
        b.proximo = t + 2 + Math.random() * 3;
      }
      ojos.current.scale.y = t < b.hasta ? 0.1 : 1;
    }

    // boca: visema del audio + volumen
    if (bocaRef.current) {
      const v = boca.visemaActual(ahora);
      const abre = Math.max(APERTURA[v], boca.volumen * 0.8);
      easing.damp(bocaRef.current.scale, "y", 0.22 + abre * 0.85, 0.05, dt);
      easing.damp(bocaRef.current.scale, "x", 1.3 - REDONDEZ[v] * 0.5, 0.06, dt);
    }

    // brazo que señala: hombro apuntando a la tarjeta en foco mientras la explica
    if (brazoIzq.current && antebrazoIzq.current) {
      let alzar = 0.1;
      let codo = -0.15;
      if (p.señalar && p.catalogo && (hablando || ahora - p.focoDesde < 2.5)) {
        local.copy(p.señalar);
        brazoIzq.current.parent!.worldToLocal(local);
        local.sub(brazoIzq.current.position);
        // ángulo en el plano frontal: 0 = brazo colgando; π/2 = horizontal hacia la tarjeta
        alzar = THREE.MathUtils.clamp(Math.atan2(local.x, -local.y), 0.4, 1.9);
        codo = -0.08;
      } else if (p.catalogo) {
        alzar = 0.35; // mano abierta hacia el catálogo, gesto de "mira"
        codo = -0.5;
      }
      easing.dampAngle(brazoIzq.current.rotation, "z", alzar, 0.22, dt);
      easing.dampAngle(brazoIzq.current.rotation, "x", p.señalar ? -0.35 : 0, 0.22, dt);
      easing.dampAngle(antebrazoIzq.current.rotation, "x", codo, 0.2, dt);
    }
    // el otro brazo acompaña al hablar (gesto de conversación) y descansa en reposo
    if (brazoDer.current && antebrazoDer.current) {
      const gesto = hablando ? 0.12 + Math.sin(t * 2.3) * 0.06 : 0.08;
      easing.dampAngle(brazoDer.current.rotation, "z", -gesto, 0.3, dt);
      easing.dampAngle(antebrazoDer.current.rotation, "x", hablando ? -0.9 + Math.sin(t * 3.1) * 0.12 : -0.2, 0.25, dt);
    }
  });

  const mat = (color: string, rough = 0.75) => <meshStandardMaterial color={color} roughness={rough} metalness={0} />;

  return (
    <group>
      {/* piernas: más anchas en el muslo */}
      {[-0.068, 0.068].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.43, 0]} castShadow>
            <cylinderGeometry args={[0.072, 0.045, 0.8, 20]} />
            {mat(PANTALON)}
          </mesh>
          <mesh position={[x, 0.03, 0.035]} castShadow>
            <boxGeometry args={[0.085, 0.06, 0.2]} />
            {mat("#1d1d20", 0.5)}
          </mesh>
        </group>
      ))}

      <group ref={torso} position={[0, 0.8, 0]}>
        {/* tronco torneado: cadera, cintura, pecho y hombros (perfil de revolución, achatado en z) */}
        <mesh scale={[1, 1, 0.7]} castShadow geometry={geoTronco}>
          {mat(UNIFORME, 0.85)}
        </mesh>
        <mesh position={[0, 0.58, 0.1]} scale={[0.5, 0.75, 0.35]}>
          <sphereGeometry args={[0.1, 16, 16]} />
          {mat(CAMISA)}
        </mesh>
        {/* cuello */}
        <mesh position={[0, 0.71, 0]}>
          <cylinderGeometry args={[0.04, 0.046, 0.1, 16]} />
          {mat(PIEL, 0.6)}
        </mesh>

        {/* cabeza */}
        <group ref={cabeza} position={[0, 0.83, 0]}>
          <mesh castShadow scale={[0.88, 1.08, 0.95]}>
            <sphereGeometry args={[0.108, 32, 32]} />
            {mat(PIEL, 0.6)}
          </mesh>
          {/* pelo: casco y moño */}
          <mesh position={[0, 0.03, -0.016]} scale={[0.95, 1.05, 1]}>
            <sphereGeometry args={[0.11, 32, 32, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            {mat(PELO, 0.9)}
          </mesh>
          <mesh position={[0, 0.06, -0.1]}>
            <sphereGeometry args={[0.048, 16, 16]} />
            {mat(PELO, 0.9)}
          </mesh>
          {/* ojos: contacto visual con la cámara */}
          <group ref={ojos} position={[0, 0.012, 0.092]}>
            {[-0.034, 0.034].map((x) => (
              <mesh key={x} position={[x, 0, 0]}>
                <sphereGeometry args={[0.011, 12, 12]} />
                <meshStandardMaterial color="#1b1b1e" roughness={0.3} />
              </mesh>
            ))}
          </group>
          {/* boca: la mueven los visemas */}
          <mesh ref={bocaRef} position={[0, -0.048, 0.094]} scale={[1, 0.25, 0.4]}>
            <sphereGeometry args={[0.021, 16, 12]} />
            <meshStandardMaterial color="#6b2f30" roughness={0.5} />
          </mesh>
        </group>

        {/* brazos: pivote en el hombro, antebrazo con pivote en el codo */}
        <Brazo lado={1} hombro={brazoIzq} codo={antebrazoIzq} />
        <Brazo lado={-1} hombro={brazoDer} codo={antebrazoDer} />
      </group>
    </group>
  );
}

/** Perfil (radio, altura) del tronco desde la entrepierna hasta la base del cuello. */
const geoTronco = new THREE.LatheGeometry(
  [
    [0, 0], [0.12, 0.02], [0.15, 0.1], [0.145, 0.2], [0.118, 0.32], [0.13, 0.44], [0.155, 0.56], [0.165, 0.62], [0.12, 0.68], [0.05, 0.7], [0, 0.7],
  ].map(([r, y]) => new THREE.Vector2(r, y)),
  40,
);

function Brazo({ lado, hombro, codo }: { lado: 1 | -1; hombro: React.RefObject<THREE.Group | null>; codo: React.RefObject<THREE.Group | null> }) {
  // lado 1 = brazo izquierdo de ella (x positiva, derecha de la pantalla)
  return (
    <group ref={hombro} position={[0.19 * lado, 0.6, 0]} rotation={[0, 0, 0.1 * lado]}>
      <mesh position={[0, -0.14, 0]} castShadow>
        <capsuleGeometry args={[0.045, 0.2, 6, 12]} />
        <meshStandardMaterial color={UNIFORME} roughness={0.85} />
      </mesh>
      <group ref={codo} position={[0, -0.28, 0]}>
        <mesh position={[0, -0.12, 0]} castShadow>
          <capsuleGeometry args={[0.038, 0.18, 6, 12]} />
          <meshStandardMaterial color={UNIFORME} roughness={0.85} />
        </mesh>
        <mesh position={[0, -0.26, 0.01]} castShadow>
          <sphereGeometry args={[0.04, 12, 12]} />
          <meshStandardMaterial color={PIEL} roughness={0.6} />
        </mesh>
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ modelo .glb

/** Nombres de clip que se buscan para cada estado (el primero que exista). */
const CLIPS: Record<EstadoVoz | "señalar", string[]> = {
  REPOSO: ["Idle", "idle", "Reposo"],
  ESCUCHANDO: ["Listening", "listening", "Escuchando", "Idle"],
  PROCESANDO: ["Thinking", "thinking", "Pensando", "Idle"],
  HABLANDO: ["Talking", "talking", "Hablando", "Idle"],
  señalar: ["Pointing", "Point", "Señalar"],
};

/**
 * Avatar .glb con animaciones y morph targets de visemas (convención Oculus: viseme_aa, viseme_O…).
 * Requisitos del archivo en docs/asesora/ARQUITECTURA.md. Probado solo a nivel de tipos: falta un
 * modelo real para validarlo.
 */
function CuerpoGLB({ url, pose }: { url: string; pose: MutableRefObject<Pose> }) {
  const { scene, animations } = useGLTF(url);
  const { actions } = useAnimations(animations, scene);
  const actual = useRef<string | null>(null);
  const cabeza = useMemo(() => scene.getObjectByName("Head") ?? scene.getObjectByName("mixamorigHead") ?? null, [scene]);
  const caras = useMemo(() => {
    const xs: THREE.Mesh[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        if (m.morphTargetDictionary && Object.keys(m.morphTargetDictionary).some((k) => k.startsWith("viseme_"))) xs.push(m);
      }
    });
    return xs;
  }, [scene]);

  useFrame((_, dt) => {
    const p = pose.current;
    // clip según el estado, con fundido de 0,35 s
    const quiere = p.señalar && p.catalogo ? "señalar" : p.voz;
    const nombre = CLIPS[quiere].find((n) => actions[n]) ?? CLIPS[p.voz].find((n) => actions[n]);
    if (nombre && nombre !== actual.current) {
      const prev = actual.current ? actions[actual.current] : null;
      actions[nombre]?.reset().fadeIn(0.35).play();
      prev?.fadeOut(0.35);
      actual.current = nombre;
    }
    // la cabeza compensa el giro del torso para mantener contacto visual
    if (cabeza) cabeza.rotation.y += ((p.catalogo ? -GIRO_TORSO * 0.8 : 0) - cabeza.rotation.y) * Math.min(1, dt * 6);

    // visemas: el activo sube a 1, el resto baja (suavizado para que no "parpadee" la boca)
    const v = `viseme_${boca.visemaActual(performance.now() / 1000)}`;
    for (const m of caras) {
      const dic = m.morphTargetDictionary!;
      const inf = m.morphTargetInfluences!;
      for (const [k, i] of Object.entries(dic)) {
        if (!k.startsWith("viseme_")) continue;
        inf[i] = THREE.MathUtils.damp(inf[i], k === v ? 1 : 0, 18, dt);
      }
      const jaw = dic["jawOpen"];
      if (jaw != null) inf[jaw] = THREE.MathUtils.damp(inf[jaw], boca.volumen * 0.6, 18, dt);
    }
  });

  return <primitive object={scene} />;
}
