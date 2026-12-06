// Server-Sent Events: el panel /admin recibe "cambio" cada vez que su cuenta vende o cambia su catálogo.
import { NextResponse } from "next/server";
import { flujoDeCambios } from "@/lib/flujoEventos";
import { esRespuesta, exigirSesion, gestionAbierta } from "@/lib/ana/peticion";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  if (!(await gestionAbierta(sesion))) return NextResponse.json({ error: "Modo gestión cerrado" }, { status: 403 });
  return flujoDeCambios(req, sesion.cuenta);
}
