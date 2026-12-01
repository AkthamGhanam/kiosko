import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { LoginBody } from "@/lib/esquemas";
import { cerrarSesion, iniciarSesion, renovarSesion, sesionActual } from "@/lib/ana/sesion";
import { COOKIE_GESTION, gestionAbierta } from "@/lib/ana/peticion";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MENSAJES = {
  credenciales: "El correo o la contraseña no coinciden.",
  desactivada: "Esta cuenta está desactivada.",
  intentos: "Demasiados intentos. Espera unos minutos y vuelve a probar.",
  servidor: "No se pudo iniciar sesión en este momento. Intenta de nuevo.",
} as const;

/** Inicia sesión con la cuenta de ANA (la misma del panel). */
export async function POST(req: Request) {
  const body = LoginBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: MENSAJES.credenciales }, { status: 400 });
  const r = await iniciarSesion(body.data.correo, body.data.clave);
  if (!r.ok) return NextResponse.json({ error: MENSAJES[r.motivo] }, { status: r.motivo === "servidor" ? 502 : 401 });
  return NextResponse.json({ ok: true, correo: r.sesion.correo });
}

/** Renueva la sesión (el navegador lo pide si una ruta respondió 401). */
export async function PUT() {
  const s = await renovarSesion();
  if (s === "sin_conexion") return NextResponse.json({ error: "Sin conexión" }, { status: 503 });
  if (!s) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  return NextResponse.json({ ok: true });
}

/** Cierra la sesión del kiosko. Con una sesión viva hace falta haber abierto el modo gestión (contraseña). */
export async function DELETE() {
  const sesion = await sesionActual();
  if (sesion && !(await gestionAbierta(sesion))) return NextResponse.json({ error: "Escribe la contraseña para salir." }, { status: 403 });
  await cerrarSesion();
  (await cookies()).delete(COOKIE_GESTION);
  return NextResponse.json({ ok: true });
}
