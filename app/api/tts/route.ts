import { NextResponse } from "next/server";
import { z } from "zod";
import { configVoz, sintetizar } from "@/lib/vozServidor";
import { idiomaVoz } from "@/lib/ana/perfil";
import { esRespuesta, exigirSesion } from "@/lib/ana/peticion";
import { sincronizar } from "@/lib/ana/sincronizar";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({ texto: z.string().trim().min(1).max(1200) });

/** Voz del asistente (mp3), en el idioma de la cuenta y con la voz que eligió para su kiosko. */
export async function POST(req: Request) {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  if (configVoz().tts !== "elevenlabs") return NextResponse.json({ error: "Sin ElevenLabs" }, { status: 503 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Texto inválido" }, { status: 400 });
  try {
    const { perfil, personalizacion } = await sincronizar(sesion);
    const audio = await sintetizar(body.data.texto, idiomaVoz(perfil), personalizacion.voz);
    return new Response(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[TTS]", e);
    return NextResponse.json({ error: "No se pudo generar la voz" }, { status: 502 });
  }
}
