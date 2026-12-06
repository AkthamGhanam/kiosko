// Sesión del kiosko: la misma cuenta de Firebase con la que la empresa entra al panel de ANA.
// El navegador nunca ve los tokens: viajan en cookies httpOnly y el servidor los verifica en cada
// petición. De ahí sale la clave del espacio de datos (igual que en ANA-AI, autenticacion/firebase.py):
// el claim "empresa" si la cuenta lo tiene, o "cuenta_<uid>". Nunca se usa un valor que mande el navegador,
// así una cuenta no puede leer ni tocar lo de otra.
import { createPublicKey, createVerify, type JsonWebKeyInput, type KeyObject } from "node:crypto";
import { cookies, headers } from "next/headers";
import { COOKIE_RENOVAR, COOKIE_TOKEN, FIREBASE, SEGUNDOS_RENOVAR, SEGUNDOS_TOKEN, opcionesCookie, renovarToken } from "./config";

export type Sesion = {
  /** Clave del espacio de datos de la cuenta, la misma que usa el servidor de ANA. */
  cuenta: string;
  uid: string;
  correo: string;
  /** ID token de Firebase, para pedir los datos de la cuenta al servidor de ANA. */
  token: string;
};

// ---------- llaves públicas de Google (se renuevan cada hora) ----------
let llaves: { hasta: number; porId: Map<string, KeyObject> } | null = null;

async function llavesPublicas(forzar = false): Promise<Map<string, KeyObject>> {
  if (!forzar && llaves && llaves.hasta > Date.now()) return llaves.porId;
  const res = await fetch(FIREBASE.urlLlaves, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!res.ok) throw new Error(`No se pudieron leer las llaves de Firebase (${res.status})`);
  const { keys } = (await res.json()) as { keys: ({ kid: string } & Record<string, unknown>)[] };
  const porId = new Map(keys.map((k) => [k.kid, createPublicKey({ key: k, format: "jwk" } as JsonWebKeyInput)]));
  llaves = { hasta: Date.now() + 60 * 60 * 1000, porId };
  return porId;
}

const deBase64Url = (s: string) => Buffer.from(s, "base64url");

/** Verifica firma, proyecto y vigencia del ID token. Devuelve sus datos o null. */
export async function verificarToken(token: string): Promise<Record<string, unknown> | null> {
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  try {
    const cabecera = JSON.parse(deBase64Url(partes[0]).toString("utf8")) as { alg?: string; kid?: string };
    const datos = JSON.parse(deBase64Url(partes[1]).toString("utf8")) as Record<string, unknown>;
    if (cabecera.alg !== "RS256" || !cabecera.kid) return null;
    let llave = (await llavesPublicas()).get(cabecera.kid);
    if (!llave) llave = (await llavesPublicas(true)).get(cabecera.kid); // Google rotó las llaves
    if (!llave) return null;
    const firmaOk = createVerify("RSA-SHA256").update(`${partes[0]}.${partes[1]}`).verify(llave, deBase64Url(partes[2]));
    if (!firmaOk) return null;
    const ahora = Date.now() / 1000;
    if (datos.aud !== FIREBASE.proyecto || datos.iss !== `https://securetoken.google.com/${FIREBASE.proyecto}`) return null;
    if (typeof datos.exp !== "number" || datos.exp < ahora - 30) return null;
    if (typeof datos.sub !== "string" || !datos.sub) return null;
    return datos;
  } catch (e) {
    console.warn("[sesión] no se pudo verificar el token:", (e as Error).message);
    return null;
  }
}

/** Mismo criterio que ANA-AI: el claim "empresa" o un espacio propio que empieza vacío. */
export function claveDeLaCuenta(datos: Record<string, unknown>): string {
  return String(datos.empresa ?? "").trim() || `cuenta_${datos.sub}`;
}

function aSesion(datos: Record<string, unknown>, token: string): Sesion {
  return { cuenta: claveDeLaCuenta(datos), uid: String(datos.sub), correo: String(datos.email ?? ""), token };
}

/** Sesión a partir de un ID token suelto (el que manda el panel de ANA en la cabecera Authorization), o null. */
export async function sesionDeToken(token: string): Promise<Sesion | null> {
  const datos = token ? await verificarToken(token) : null;
  return datos ? aSesion(datos, token) : null;
}

/** Sesión de la petición actual, o null si no hay una válida. */
export async function sesionActual(): Promise<Sesion | null> {
  const token = (await cookies()).get(COOKIE_TOKEN)?.value;
  if (!token) return null;
  const datos = await verificarToken(token);
  return datos ? aSesion(datos, token) : null;
}

export type ResultadoLogin = { ok: true; sesion: Sesion } | { ok: false; motivo: "credenciales" | "desactivada" | "intentos" | "servidor" };

/** Inicia sesión con correo y contraseña y deja las cookies puestas. */
export async function iniciarSesion(correo: string, clave: string): Promise<ResultadoLogin> {
  let res: Response;
  try {
    res = await fetch(`${FIREBASE.urlLogin}?key=${encodeURIComponent(FIREBASE.apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: correo, password: clave, returnSecureToken: true }),
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
  } catch {
    return { ok: false, motivo: "servidor" };
  }
  const j = (await res.json().catch(() => null)) as { idToken?: string; refreshToken?: string; error?: { message?: string } } | null;
  if (!res.ok || !j?.idToken || !j.refreshToken) {
    const codigo = j?.error?.message ?? "";
    if (/USER_DISABLED/.test(codigo)) return { ok: false, motivo: "desactivada" };
    if (/TOO_MANY_ATTEMPTS/.test(codigo)) return { ok: false, motivo: "intentos" };
    if (res.status === 400) return { ok: false, motivo: "credenciales" };
    return { ok: false, motivo: "servidor" };
  }
  const datos = await verificarToken(j.idToken);
  if (!datos) return { ok: false, motivo: "servidor" };
  await ponerCookies(j.idToken, j.refreshToken);
  return { ok: true, sesion: aSesion(datos, j.idToken) };
}

/** Comprueba la contraseña de la cuenta sin cambiar la sesión (para salir del kiosko o abrir el panel). */
export async function claveCorrecta(correo: string, clave: string): Promise<boolean> {
  try {
    const res = await fetch(`${FIREBASE.urlLogin}?key=${encodeURIComponent(FIREBASE.apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: correo, password: clave, returnSecureToken: false }),
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function ponerCookies(token: string, renovar: string) {
  const c = await cookies();
  const https = (await headers()).get("x-forwarded-proto")?.split(",")[0].trim() === "https";
  c.set(COOKIE_TOKEN, token, opcionesCookie(SEGUNDOS_TOKEN, https));
  c.set(COOKIE_RENOVAR, renovar, opcionesCookie(SEGUNDOS_RENOVAR, https));
}

export async function cerrarSesion() {
  const c = await cookies();
  c.delete(COOKIE_TOKEN);
  c.delete(COOKIE_RENOVAR);
}

/**
 * Renueva la sesión con el token de renovación (lo llama el navegador si una petición responde 401).
 * El caso normal lo cubre el middleware, que renueva antes de que el token caduque.
 */
export async function renovarSesion(): Promise<Sesion | null | "sin_conexion"> {
  const c = await cookies();
  const renovar = c.get(COOKIE_RENOVAR)?.value;
  if (!renovar) return null;
  const r = await renovarToken(renovar);
  if (r === "sin_conexion") return "sin_conexion";
  if (r === "rechazada") {
    await cerrarSesion();
    return null;
  }
  const datos = await verificarToken(r.token);
  if (!datos) return null;
  await ponerCookies(r.token, r.renovar);
  return aSesion(datos, r.token);
}
