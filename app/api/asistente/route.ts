import { NextResponse, after } from "next/server";
import { AsistenteBody } from "@/lib/esquemas";
import { listarProductos } from "@/lib/pedidos";
import { responder } from "@/lib/agente";
import { registrarNoEntendida } from "@/lib/admin";
import { esRespuesta, exigirSesion } from "@/lib/ana/peticion";
import { descontarEnAna, sincronizar } from "@/lib/ana/sincronizar";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Un mensaje del cliente al asistente de la cuenta que tiene la sesión en este kiosko. */
export async function POST(req: Request) {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  const body = AsistenteBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Mensaje inválido" }, { status: 400 });
  const { perfil } = await sincronizar(sesion);
  const productos = await listarProductos(sesion.cuenta);
  const r = await responder(body.data, { cuenta: sesion.cuenta, perfil, productos });
  // el asistente abrió el menú porque no entendió o el producto era ambiguo: se guarda para revisarlo
  if (r.abrirMenu) await registrarNoEntendida(sesion.cuenta, body.data.mensaje, r.respuesta, r.categoriaMenu ? "ambiguo" : "no_entendido", body.data.canal);
  if (r.factura) after(() => descontarEnAna(sesion).catch(() => 0));
  return NextResponse.json(r);
}
