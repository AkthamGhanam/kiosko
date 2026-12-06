// Muestra de voz para el panel de ANA: la empresa oye cómo sonará su kiosko antes de guardar.
import { z } from "zod";
import { audioParaPanel, paraPanel, permisoPanel, esRespuesta, sesionDePanel } from "@/lib/ana/peticion";
import { normalizar } from "@/lib/personalizacion";
import { configVoz, sintetizar } from "@/lib/vozServidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const OPTIONS = permisoPanel;

const Body = z.object({
  texto: z.string().trim().min(1).max(220),
  voz: z.unknown().optional(),
  idioma: z.enum(["es", "en", "pt"]).optional(),
});

export async function POST(req: Request) {
  const sesion = await sesionDePanel(req);
  if (esRespuesta(sesion)) return sesion;
  if (configVoz().tts !== "elevenlabs") return paraPanel({ error: "Este kiosko habla con la voz del navegador." }, 503);
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return paraPanel({ error: "Datos inválidos" }, 400);
  try {
    // la voz y la velocidad pasan por la misma validación que al guardar
    const { voz } = normalizar({ voz: body.data.voz });
    return audioParaPanel(await sintetizar(body.data.texto, body.data.idioma, voz));
  } catch (e) {
    console.error("[panel/voz]", e);
    return paraPanel({ error: "No se pudo generar la voz. Revisa que el ID de la voz exista." }, 502);
  }
}
