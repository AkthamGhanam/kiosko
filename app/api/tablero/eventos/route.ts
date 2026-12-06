// Server-Sent Events de la pantalla de pedidos: "cambio" con cada pedido nuevo o que cambia de estado.
import { flujoDeCambios } from "@/lib/flujoEventos";
import { esRespuesta, exigirSesion } from "@/lib/ana/peticion";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  return flujoDeCambios(req, sesion.cuenta);
}
