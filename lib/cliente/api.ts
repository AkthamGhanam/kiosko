"use client";
// Todas las llamadas del kiosko a su servidor pasan por aquí. La sesión viaja en cookies httpOnly;
// si una ruta responde 401 se intenta renovarla una vez y, si ya no se puede, el kiosko vuelve a la
// pantalla de acceso.

let alTerminar: () => void = () => {};
/** El orquestador registra qué hacer cuando la sesión termina. */
export function alTerminarSesion(f: () => void) {
  alTerminar = f;
}

export async function api(url: string, init: RequestInit = {}): Promise<Response> {
  const pedir = () => fetch(url, { ...init, cache: "no-store" });
  let res = await pedir();
  if (res.status !== 401) return res;
  const renovada = await fetch("/api/sesion", { method: "PUT" }).catch(() => null);
  if (renovada?.ok) res = await pedir();
  // 503: no hubo forma de preguntar (sin internet); la sesión se conserva
  if (res.status === 401 && renovada?.status !== 503) alTerminar();
  return res;
}
