import { NextResponse } from "next/server";
import { obtenerResumen } from "@/lib/admin";
import { esRespuesta, exigirSesion, gestionAbierta } from "@/lib/ana/peticion";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  if (!(await gestionAbierta(sesion))) return NextResponse.json({ error: "Modo gestión cerrado" }, { status: 403 });
  return NextResponse.json(await obtenerResumen(sesion.cuenta));
}
