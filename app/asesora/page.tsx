import { Cargador } from "./Cargador";

export const dynamic = "force-dynamic";

/**
 * Kiosko de la asesora 3D, solo por voz.
 *   /asesora              cuenta con sesión (cae a demo si no hay sesión)
 *   /asesora?demo=1       catálogo de ejemplo, sin red ni claves
 *   &teclado=1            campo de texto para probar sin micrófono (desarrollo)
 *   &sensor=teclado|ws    presencia simulada con la tecla P, o sensor local por WebSocket
 *   &glb=/modelos/a.glb   avatar con animaciones y visemas en lugar del placeholder
 *   &subtitulos=0         oculta el subtítulo (no recomendado: ver docs/asesora)
 */
export default async function Pagina({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const glb = q.glb && /^\/[\w\-/.]+\.glb$/.test(q.glb) ? q.glb : process.env.NEXT_PUBLIC_ASESORA_GLB || undefined;
  return (
    <Cargador
      demo={q.demo === "1"}
      teclado={q.teclado === "1"}
      glb={glb}
      subtitulos={q.subtitulos !== "0"}
      sensor={q.sensor === "teclado" ? "teclado" : q.sensor === "ws" ? "ws" : "ninguno"}
    />
  );
}
