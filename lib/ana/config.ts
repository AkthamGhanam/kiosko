// Conexión del kiosko con ANA: el mismo proyecto de Firebase que usa el panel (ANA-orb)
// para iniciar sesión y el servidor de ANA-AI de donde salen la ficha y el inventario.
// Todo se puede cambiar con variables de entorno; los valores por defecto son los del panel.
//
// Este archivo también lo usa el middleware (runtime edge): no debe importar módulos de Node.

const env = (k: string) => process.env[k]?.trim() || "";

/** Simulador local (npm run demo): sustituye a Firebase y al servidor de ANA para probar sin cuentas reales. */
const SIMULADOR = env("ANA_SIMULADOR_URL").replace(/\/+$/, "");

export const ANA = {
  /** Raíz del servidor de ANA-AI (sin /query). */
  api: (env("ANA_API_URL") || SIMULADOR || "https://3-134-231-79.sslip.io").replace(/\/query\/?$/i, "").replace(/\/+$/, ""),
  /** Segundos que se reutiliza la última copia de la ficha y el inventario antes de volver a pedirlos. */
  segundosCopia: Number(env("ANA_SINCRONIZAR_SEGUNDOS")) || 60,
  /** Al confirmar un pedido se descuentan las existencias en el inventario de ANA. "0" lo apaga. */
  descontar: env("ANA_DESCONTAR_INVENTARIO") !== "0",
  timeoutMs: Number(env("ANA_TIMEOUT_MS")) || 8000,
};

export const FIREBASE = {
  // Configuración web del proyecto (no es secreta: es la misma que lleva el panel en su HTML).
  apiKey: env("FIREBASE_API_KEY") || "AIzaSyDaGsG5h7lijk8bIj5Fpx8qLMlSiSAa-Bg",
  proyecto: env("FIREBASE_PROJECT_ID") || "ana-demo-c6a27",
  urlLogin: SIMULADOR ? `${SIMULADOR}/firebase/login` : "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword",
  urlRenovar: SIMULADOR ? `${SIMULADOR}/firebase/token` : "https://securetoken.googleapis.com/v1/token",
  urlLlaves: SIMULADOR ? `${SIMULADOR}/firebase/llaves` : "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
};

export const COOKIE_TOKEN = "kiosko_sesion";
export const COOKIE_RENOVAR = "kiosko_renovar";
/** El token de Firebase dura 60 minutos; la cookie vence antes para renovarlo sin que llegue a caducar en uso. */
export const SEGUNDOS_TOKEN = 50 * 60;
export const SEGUNDOS_RENOVAR = 60 * 24 * 60 * 60;

/** `https`: si la página se sirve por https (en una red local por http la cookie no puede ser "secure"). */
export function opcionesCookie(maxAge: number, https: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure: https, path: "/", maxAge };
}

export type Renovacion = { token: string; renovar: string } | "rechazada" | "sin_conexion";

/**
 * Pide a Firebase un token nuevo con el de renovación.
 * "rechazada": la cuenta ya no puede entrar (desactivada, borrada o con otra contraseña).
 * "sin_conexion": no se pudo preguntar; la sesión se conserva y se reintenta después.
 */
export async function renovarToken(renovar: string): Promise<Renovacion> {
  try {
    const res = await fetch(`${FIREBASE.urlRenovar}?key=${encodeURIComponent(FIREBASE.apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: renovar }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (res.status === 400 || res.status === 401 || res.status === 403) return "rechazada";
    if (!res.ok) return "sin_conexion";
    const j = (await res.json()) as { id_token?: string; refresh_token?: string };
    return j.id_token ? { token: j.id_token, renovar: j.refresh_token || renovar } : "sin_conexion";
  } catch {
    return "sin_conexion";
  }
}
