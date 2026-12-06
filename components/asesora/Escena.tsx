"use client";
// Escena 3D: estudio claro, luz global suave y sombra de contacto. Sin HDR descargado de internet:
// el entorno se arma con Lightformers locales (el kiosko debe verse igual sin conexión).
import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { AdaptiveDpr, ContactShadows, Environment, Lightformer, PerformanceMonitor } from "@react-three/drei";
import { useState } from "react";
import { Asesora } from "./Asesora";
import { Catalogo } from "./Catalogo";
import { CAMARA } from "./disposicion";

export function Escena({ glb }: { glb?: string }) {
  // si la GPU del tótem no da 60 fps, se baja la resolución interna antes que los cuadros
  const [dpr, setDpr] = useState(1.5);
  return (
    <Canvas
      shadows
      dpr={dpr}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: CAMARA.fov, position: [0, CAMARA.y, CAMARA.distancia], near: 0.1, far: 50 }}
      onCreated={({ camera }) => camera.lookAt(0, CAMARA.mira, 0)}
      aria-hidden
    >
      <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(1.5)} />
      <AdaptiveDpr pixelated={false} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[1.5, 4, 3]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} />
      <Environment resolution={256} frames={1}>
        {/* caja de luz cenital y dos rebotes laterales: luz de estudio fotográfico */}
        <Lightformer form="rect" intensity={2.2} position={[0, 4, 1]} rotation-x={Math.PI / 2} scale={[6, 3, 1]} />
        <Lightformer form="rect" intensity={1.1} position={[-4, 1.5, 2]} rotation-y={Math.PI / 2.5} scale={[3, 4, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[4, 1.5, 2]} rotation-y={-Math.PI / 2.5} scale={[3, 4, 1]} color="#fff4e8" />
      </Environment>
      <Suspense fallback={null}>
        <Asesora glb={glb} />
      </Suspense>
      <Catalogo />
      <ContactShadows position={[0, 0, 0]} scale={4} blur={2.4} far={2} opacity={0.42} resolution={512} color="#4a4038" />
    </Canvas>
  );
}
