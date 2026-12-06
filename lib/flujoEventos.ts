// Server-Sent Events: avisa "cambio" cada vez que la cuenta vende, cambia su catálogo, su
// personalización o el estado de un pedido. Lo usan /admin y la pantalla de pedidos.
import { bus, type Aviso } from "./eventos";

export function flujoDeCambios(req: Request, cuenta: string): Response {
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
