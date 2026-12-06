// Pantalla de pedidos de la cuenta con la sesión abierta: lo que está en preparación y lo listo para retirar.
// No pide la contraseña del modo gestión: es una pantalla que queda encendida todo el día en el local
// y solo muestra y mueve pedidos; no deja ver ventas ni salir de la cuenta.
import { NextResponse } from "next/server";
import { esRespuesta, exigirSesion } from "@/lib/ana/peticion";
import { sincronizar } from "@/lib/ana/sincronizar";
import { pedidosDelTablero } from "@/lib/tablero";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  const [{ perfil, personalizacion }, pedidos] = await Promise.all([sincronizar(sesion), pedidosDelTablero(sesion.cuenta)]);
  return NextResponse.json({ empresa: perfil.empresa, idioma: perfil.idioma, personalizacion, ...pedidos, ahora: new Date().toISOString() });
}
