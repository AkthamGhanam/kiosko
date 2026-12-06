// Lo que comparten todas las rutas del servidor: ninguna responde sin una sesión válida,
// y todas trabajan con la cuenta que sale de esa sesión.
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE_RENOVAR, opcionesCookie } from "./config";
import { sesionActual, sesionDeToken, type Sesion } from "./sesion";

export const sinSesion = () => NextResponse.json({ error: "Sin sesión" }, { status: 401 });

/** La sesión de la petición, o la respuesta 401 que hay que devolver. */
export async function exigirSesion(): Promise<Sesion | NextResponse> {
  return (await sesionActual()) ?? sinSesion();
}

export const esRespuesta = (x: unknown): x is NextResponse => x instanceof NextResponse;

// ---------- rutas para el panel de ANA (/api/panel) ----------
// El panel es otra web (otro origen): no usa las cookies del kiosko, manda el ID token de la cuenta
// en la cabecera Authorization, el mismo que le manda a ANA-AI. La cuenta sale de ese token ya
// verificado, así que estas rutas se pueden llamar desde cualquier origen sin exponer nada de nadie.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, ngrok-skip-browser-warning",
  "Access-Control-Max-Age": "600",
};

export const paraPanel = (cuerpo: unknown, estado = 200) => NextResponse.json(cuerpo, { status: estado, headers: CORS });
export const audioParaPanel = (audio: ArrayBuffer) => new Response(audio, { headers: { ...CORS, "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
/** Respuesta a la consulta previa (OPTIONS) que hace el navegador antes de cada petición del panel. */
export const permisoPanel = () => new Response(null, { status: 204, headers: CORS });

/** La sesión del panel (solo por token, nunca por cookie), o la respuesta 401 que hay que devolver. */
export async function sesionDePanel(req: Request): Promise<Sesion | NextResponse> {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  return (m && (await sesionDeToken(m[1]))) || paraPanel({ error: "Sin sesión" }, 401);
}

// ---------- modo gestión ----------
// El kiosko queda con la sesión de la empresa abierta frente al público. Para salir de la cuenta o
// ver el panel de pedidos hay que escribir la contraseña; eso abre el "modo gestión" unos minutos.
// La cookie es un resumen del token de renovación (que el navegador no puede leer) y de la cuenta:
// no se puede fabricar desde la página ni sirve para otra cuenta.
export const COOKIE_GESTION = "kiosko_gestion";
const MINUTOS_GESTION = 20;

async function marcaGestion(sesion: Sesion): Promise<string | null> {
  const renovar = (await cookies()).get(COOKIE_RENOVAR)?.value;
  return renovar ? createHash("sha256").update(`gestion:${sesion.uid}:${renovar}`).digest("hex") : null;
}

export async function abrirGestion(sesion: Sesion) {
  const marca = await marcaGestion(sesion);
  if (!marca) return;
  const https = (await headers()).get("x-forwarded-proto")?.split(",")[0].trim() === "https";
  (await cookies()).set(COOKIE_GESTION, marca, opcionesCookie(MINUTOS_GESTION * 60, https));
}

export async function gestionAbierta(sesion: Sesion): Promise<boolean> {
  const marca = await marcaGestion(sesion);
  const cookie = (await cookies()).get(COOKIE_GESTION)?.value;
  if (!marca || !cookie || cookie.length !== marca.length) return false;
  return timingSafeEqual(Buffer.from(cookie), Buffer.from(marca));
}
