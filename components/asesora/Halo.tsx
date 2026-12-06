"use client";
// Feedback de estado sin texto: un anillo de luz en el suelo y un resplandor detrás de la asesora.
// Cada estado se distingue por FORMA y MOVIMIENTO, no solo por color (daltonismo, marca blanca):
//   REPOSO      anillo tenue que respira despacio
//   ESCUCHANDO  anillo nítido y más abierto, con ondas que salen hacia fuera (te oigo)
//   PROCESANDO  un arco que gira (estoy pensando)
//   HABLANDO    el anillo late con la voz (volumen + visema)
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { easing } from "maath";
import * as THREE from "three";
import { useAsesora } from "@/lib/asesora/maquina";
import { APERTURA, boca } from "@/lib/asesora/visemas";

const ACENTO = new THREE.Color("#3b6cf6");
const NEUTRO = new THREE.Color("#b9b3aa");
const BLANCO = new THREE.Color("#ffffff");
const AZULADO = new THREE.Color("#dfe7ff");

function texturaResplandor() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.45, "rgba(255,255,255,0.35)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function Halo() {
  const voz = useAsesora((s) => s.voz);
  const anillo = useRef<THREE.Mesh>(null);
  const arco = useRef<THREE.Mesh>(null);
  const onda = useRef<THREE.Mesh>(null);
  const resplandor = useRef<THREE.Mesh>(null);
  const tex = useMemo(texturaResplandor, []);
  const color = useMemo(() => new THREE.Color(), []);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const vozAhora = boca.volumen + APERTURA[boca.visemaActual(performance.now() / 1000)] * 0.5;
    const objetivo = {
      REPOSO: { escala: 1 + Math.sin(t * 1.2) * 0.03, opacidad: 0.35, arco: 0, onda: 0, brillo: 0.25 },
      ESCUCHANDO: { escala: 1.18, opacidad: 0.95, arco: 0, onda: 0.6, brillo: 0.6 },
      PROCESANDO: { escala: 1.05, opacidad: 0.25, arco: 1, onda: 0, brillo: 0.4 },
      HABLANDO: { escala: 1.06 + vozAhora * 0.12, opacidad: 0.8, arco: 0, onda: 0, brillo: 0.45 + vozAhora * 0.25 },
    }[voz];

    color.copy(voz === "REPOSO" ? NEUTRO : ACENTO);
    if (anillo.current) {
      easing.damp3(anillo.current.scale, [objetivo.escala, objetivo.escala, 1], 0.12, dt);
      const m = anillo.current.material as THREE.MeshBasicMaterial;
      easing.damp(m, "opacity", objetivo.opacidad, 0.15, dt);
      easing.dampC(m.color, color, 0.2, dt);
    }
    if (arco.current) {
      arco.current.rotation.z = -t * 3.2;
      easing.damp(arco.current.material as THREE.MeshBasicMaterial, "opacity", objetivo.arco, 0.12, dt);
    }
    if (onda.current) {
      const fase = (t * 0.9) % 1; // onda que sale cada ~1,1 s
      onda.current.scale.setScalar(1.15 + fase * 0.6);
      (onda.current.material as THREE.MeshBasicMaterial).opacity = objetivo.onda * (1 - fase);
    }
    if (resplandor.current) {
      const m = resplandor.current.material as THREE.MeshBasicMaterial;
      easing.damp(m, "opacity", objetivo.brillo, 0.2, dt);
      easing.dampC(m.color, voz === "REPOSO" ? BLANCO : AZULADO, 0.3, dt);
    }
  });

  return (
    <group>
      {/* en el suelo, bajo los pies */}
      <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <mesh ref={anillo}>
          <ringGeometry args={[0.29, 0.31, 96]} />
          <meshBasicMaterial transparent opacity={0.3} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={arco}>
          <ringGeometry args={[0.33, 0.355, 64, 1, 0, Math.PI * 0.6]} />
          <meshBasicMaterial color={ACENTO} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={onda}>
          <ringGeometry args={[0.29, 0.3, 96]} />
          <meshBasicMaterial color={ACENTO} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
      {/* resplandor suave detrás del torso */}
      <mesh ref={resplandor} position={[0, 1.2, -0.45]} scale={[1.6, 1.9, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={tex} transparent opacity={0.25} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
