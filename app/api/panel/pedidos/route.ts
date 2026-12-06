// Pedidos del kiosko para el panel de ANA (Conexiones → Kiosko). La cuenta sale del token.
import { paraPanel, permisoPanel, esRespuesta, sesionDePanel } from "@/lib/ana/peticion";
import { pedidosParaPanel } from "@/lib/tablero";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const OPTIONS = permisoPanel;

/** ?desde=<ISO>: comienzo del día de quien mira el panel (para "hoy"). ?limite=<n>: cuántos pedidos traer. */
export async function GET(req: Request) {
  const sesion = await sesionDePanel(req);
  if (esRespuesta(sesion)) return sesion;
  const q = new URL(req.url).searchParams;
  const pedida = new Date(q.get("desde") ?? "");
  const medianoche = new Date();
  medianoche.setHours(0, 0, 0, 0);
  // "hoy" nunca abarca más de dos días, venga lo que venga en la dirección
  const desde = !Number.isNaN(pedida.getTime()) && Date.now() - pedida.getTime() < 48 * 60 * 60 * 1000 ? pedida : medianoche;
  const limite = Math.min(50, Math.max(1, Number(q.get("limite")) || 20));
  return paraPanel(await pedidosParaPanel(sesion.cuenta, desde, limite));
}
