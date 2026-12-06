// Personalización del kiosko, para el panel de ANA (Empresa → Kiosko). La cuenta sale del token.
import { z } from "zod";
import { paraPanel, permisoPanel, esRespuesta, sesionDePanel } from "@/lib/ana/peticion";
import { guardarPersonalizacion, imagenDeFondo, leerPersonalizacion } from "@/lib/personalizacionServidor";
import { configVoz } from "@/lib/vozServidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const OPTIONS = permisoPanel;

/** Lo guardado. Con ?imagen=1 trae también la imagen de fondo (data URL) para la vista previa del panel. */
export async function GET(req: Request) {
  const sesion = await sesionDePanel(req);
  if (esRespuesta(sesion)) return sesion;
  const personalizacion = await leerPersonalizacion(sesion.cuenta);
  let imagenFondo: string | null = null;
  if (personalizacion.fondo.imagen && new URL(req.url).searchParams.has("imagen")) {
    const img = await imagenDeFondo(sesion.cuenta);
    if (img) imagenFondo = `data:${img.tipo};base64,${Buffer.from(img.datos).toString("base64")}`;
  }
  return paraPanel({ personalizacion, imagenFondo, voz: configVoz().tts });
}

const Body = z.object({
  personalizacion: z.unknown(),
  /** data URL para cambiar la imagen de fondo, null para quitarla; si no viene, se deja la que haya */
  imagenFondo: z.string().max(2_200_000).nullable().optional(),
});

export async function PUT(req: Request) {
  const sesion = await sesionDePanel(req);
  if (esRespuesta(sesion)) return sesion;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return paraPanel({ error: "Datos inválidos" }, 400);
  const r = await guardarPersonalizacion(sesion.cuenta, body.data.personalizacion, body.data.imagenFondo);
  return r.ok ? paraPanel({ personalizacion: r.personalizacion }) : paraPanel({ error: r.error }, 400);
}
