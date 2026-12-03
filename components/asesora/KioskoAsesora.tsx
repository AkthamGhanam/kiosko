"use client";
// Raíz del kiosko de la asesora: marco 9:16, escena, subtítulo accesible y el arranque de la voz.
// En pantalla no hay ningún control. El campo de texto solo aparece en desarrollo con ?teclado=1.
import { useEffect, useRef, useState } from "react";
import { arrancar, useDatos } from "@/lib/asesora/orquestador";
import { useAsesora } from "@/lib/asesora/maquina";
import { sensorTeclado, sensorWebSocket, sinSensor } from "@/lib/asesora/presencia";
import type { OidoManual } from "@/lib/asesora/voz";
import { Escena } from "./Escena";
import "./asesora.css";

export type OpcionesKiosko = { demo: boolean; teclado: boolean; glb?: string; subtitulos: boolean; sensor: "ninguno" | "teclado" | "ws" };

export function KioskoAsesora(o: OpcionesKiosko) {
  const manual = useRef<OidoManual | null>(null);
  useEffect(() => {
    const sensor = o.sensor === "teclado" ? sensorTeclado : o.sensor === "ws" ? sensorWebSocket() : sinSensor;
    const k = arrancar({ demo: o.demo, teclado: o.teclado, sensor });
    manual.current = k.oidoManual;
    return k.apagar;
  }, [o.demo, o.teclado, o.sensor]);

  const voz = useAsesora((s) => s.voz);
  const sesion = useAsesora((s) => s.sesion);
  const catalogo = useAsesora((s) => s.vista.abierto);
  const modo = useDatos((d) => d.modo);

  return (
    <main className="as-pantalla">
      <div className="as-marco" data-voz={voz} data-sesion={sesion} data-catalogo={catalogo}>
        <Escena glb={o.glb} />
        {o.subtitulos && <Subtitulo />}
        {/* estado para lectores de pantalla (la pantalla no dice nada en texto visible) */}
        <p className="as-oculto" role="status" aria-live="polite">
          {{ REPOSO: "Esperando", ESCUCHANDO: "Escuchando", PROCESANDO: "Pensando", HABLANDO: "Hablando" }[voz]}
        </p>
        {modo === "demo" && <div className="as-marca-demo">demo</div>}
      </div>
      {o.teclado && <EntradaDesarrollo manual={manual} />}
    </main>
  );
}

/**
 * Subtítulo de lo que dice la asesora. Discreto (una línea, se desvanece), pero no opcional por
 * defecto: en un local ruidoso, y para personas sordas o con hipoacusia, es la única vía.
 */
function Subtitulo() {
  const dicho = useAsesora((s) => s.dicho);
  const voz = useAsesora((s) => s.voz);
  return (
    <p className={`as-subtitulo ${voz === "HABLANDO" && dicho ? "as-visible" : ""}`} aria-live="polite">
      {dicho}
    </p>
  );
}

function EntradaDesarrollo({ manual }: { manual: React.RefObject<OidoManual | null> }) {
  const [t, setT] = useState("");
  return (
    <form
      className="as-dev"
      onSubmit={(e) => {
        e.preventDefault();
        if (t.trim()) manual.current?.escribir(t.trim());
        setT("");
      }}
    >
      <input value={t} onChange={(e) => setT(e.target.value)} placeholder="Escribe lo que diría el cliente (solo desarrollo)" autoFocus />
      <span>P = llega / se va una persona</span>
    </form>
  );
}
