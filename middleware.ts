// Dos trabajos antes de cada petición: rechazar las que vienen de otra web y mantener viva la sesión.
//
// Mantiene viva la sesión del kiosko sin que nadie tenga que volver a escribir la contraseña:
// cuando la cookie del token ya venció (dura menos que el token) y sigue la de renovación, se pide
// un token nuevo a Firebase antes de atender la petición. Si Firebase la rechaza (cuenta desactivada
// o borrada, contraseña cambiada), la sesión termina y el kiosko vuelve a la pantalla de acceso.
import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_RENOVAR, COOKIE_TOKEN, SEGUNDOS_RENOVAR, SEGUNDOS_TOKEN, opcionesCookie, renovarToken } from "@/lib/ana/config";

export async function middleware(req: NextRequest) {
  // Las rutas que cambian algo (entrar, salir, pedir) solo se aceptan desde la propia página del kiosko:
  // otra web no puede iniciar o cerrar la sesión de este equipo ni registrar pedidos por él.
  const origen = req.headers.get("origin");
  // Excepción: /api/panel es para el panel de ANA, que vive en otro origen. Esas rutas no miran las cookies:
  // exigen el token de la cuenta en la cabecera Authorization, que otra web no puede conseguir.
  const ruta = req.nextUrl.pathname;
  if (origen && req.method !== "GET" && req.method !== "HEAD" && ruta.startsWith("/api/") && !ruta.startsWith("/api/panel/")) {
    const anfitrion = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    let mismo = false;
    try {
      mismo = new URL(origen).host === anfitrion;
    } catch {
      /* origen ilegible: se rechaza */
    }
    if (!mismo) return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
  }

  const renovar = req.cookies.get(COOKIE_RENOVAR)?.value;
  if (!renovar || req.cookies.get(COOKIE_TOKEN)?.value) return NextResponse.next();

  const r = await renovarToken(renovar);
  if (r === "sin_conexion") return NextResponse.next(); // se reintenta en la siguiente petición
  if (r === "rechazada") {
    const res = NextResponse.next();
    res.cookies.delete(COOKIE_RENOVAR);
    return res;
  }
  // la petición en curso ya ve el token nuevo, y el navegador lo guarda
  req.cookies.set(COOKIE_TOKEN, r.token);
  req.cookies.set(COOKIE_RENOVAR, r.renovar);
  const res = NextResponse.next({ request: { headers: req.headers } });
  const https = (req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? req.nextUrl.protocol.replace(":", "")) === "https";
  res.cookies.set(COOKIE_TOKEN, r.token, opcionesCookie(SEGUNDOS_TOKEN, https));
  res.cookies.set(COOKIE_RENOVAR, r.renovar, opcionesCookie(SEGUNDOS_RENOVAR, https));
  return res;
}

export const config = {
  // todo menos los archivos estáticos de Next
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
