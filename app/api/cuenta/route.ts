import { NextResponse, after } from "next/server";
import { esRespuesta, exigirSesion } from "@/lib/ana/peticion";
import { descontarEnAna, sincronizar } from "@/lib/ana/sincronizar";
import { listarProductos } from "@/lib/pedidos";
import { configVoz } from "@/lib/vozServidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Todo lo que el kiosko muestra de la cuenta que inició sesión: el perfil de su asistente y de su
 * empresa, su catálogo (lo que esa cuenta cargó en ANA) y cómo personalizó su kiosko en el panel.
 * Con ?forzar=1 se vuelve a pedir ya.
 */
export async function GET(req: Request) {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  const estado = await sincronizar(sesion, { forzar: new URL(req.url).searchParams.has("forzar") });
  // lo vendido que ANA todavía no descontó se reintenta después de responder
  after(() => descontarEnAna(sesion).catch(() => 0));
  return NextResponse.json({
    correo: sesion.correo,
    perfil: estado.perfil,
    personalizacion: estado.personalizacion,
    conectado: estado.conectado,
    sinInventario: estado.sinInventario,
    productos: await listarProductos(sesion.cuenta),
    voz: configVoz(),
  });
}
