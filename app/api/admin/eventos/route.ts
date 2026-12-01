// Server-Sent Events: el panel /admin recibe "cambio" cada vez que su cuenta vende o cambia su catálogo.
import { NextResponse } from "next/server";
import { bus, type Aviso } from "@/lib/eventos";
import { esRespuesta, exigirSesion, gestionAbierta } from "@/lib/ana/peticion";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  if (!(await gestionAbierta(sesion))) return NextResponse.json({ error: "Modo gestión cerrado" }, { status: 403 });
  const { cuenta } = sesion;
  const enc = new TextEncoder();
  let limpiar = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const enviar = (evento: string, data: unknown) => {
        try {
          controller.enqueue(enc.encode(`event: ${evento}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          limpiar();
        }
      };
      // solo los avisos de la cuenta de esta sesión
      const onCambio = (a: Aviso) => a.cuenta === cuenta && enviar("cambio", { motivo: a.motivo, en: a.en });
      bus.on("cambio", onCambio);
      const latido = setInterval(() => enviar("latido", { en: Date.now() }), 15000);
      enviar("hola", { en: Date.now() });
      limpiar = () => {
        clearInterval(latido);
        bus.off("cambio", onCambio);
      };
      req.signal.addEventListener("abort", () => {
        limpiar();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      limpiar();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
