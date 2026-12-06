"use client";
// Three.js necesita el navegador (WebGL, AudioContext, SpeechRecognition): la escena no se
// renderiza en el servidor.
import dynamic from "next/dynamic";
import type { OpcionesKiosko } from "@/components/asesora/KioskoAsesora";

const KioskoAsesora = dynamic(() => import("@/components/asesora/KioskoAsesora").then((m) => m.KioskoAsesora), { ssr: false });

export function Cargador(o: OpcionesKiosko) {
  return <KioskoAsesora {...o} />;
}
