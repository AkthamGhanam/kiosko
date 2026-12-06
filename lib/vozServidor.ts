// Voz del lado del servidor: ElevenLabs para hablar y transcribir, Groq Whisper como
// respaldo para transcribir. Las claves nunca llegan al navegador.
import { textoParaVoz } from "./vozTexto";

const EL = "https://api.elevenlabs.io/v1";
const env = (k: string, d = "") => process.env[k]?.trim() || d;

export function configVoz() {
  const eleven = Boolean(env("ELEVENLABS_API_KEY"));
  const groq = Boolean(env("GROQ_API_KEY"));
  return {
    tts: eleven ? ("elevenlabs" as const) : ("navegador" as const),
    stt: eleven && env("ELEVENLABS_STT", "1") !== "0" ? ("elevenlabs" as const) : groq ? ("groq" as const) : ("navegador" as const),
  };
}

/** Devuelve el audio (mp3) de la frase. `idioma` es el de la cuenta ("es", "en", "pt"); sin él, ElevenLabs lo detecta. */
export type OpcionesVoz = {
  /** voz de ElevenLabs que eligió la empresa para su kiosko ("" = la del kiosko) */
  id?: string;
  /** velocidad que eligió la empresa (0 = la del kiosko) */
  velocidad?: number;
};

/** Voz y velocidad con las que habla el kiosko cuando la empresa no eligió otras. */
export const vozPorDefecto = () => ({ id: env("ELEVENLABS_VOICE_ID", "9Ux14cxOYULytGFBVsW4"), velocidad: Number(env("ELEVENLABS_VELOCIDAD", "1.15")) || 1.15 });

export async function sintetizar(texto: string, idioma?: string, opciones: OpcionesVoz = {}): Promise<ArrayBuffer> {
  const defecto = vozPorDefecto();
  const voz = opciones.id || defecto.id;
  const res = await fetch(`${EL}/text-to-speech/${encodeURIComponent(voz)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": env("ELEVENLABS_API_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({
      text: textoParaVoz(texto, idioma ?? "es").slice(0, 800),
      model_id: env("ELEVENLABS_MODEL", "eleven_flash_v2_5"),
      ...(idioma ? { language_code: idioma } : {}),
      voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true, speed: opciones.velocidad || defecto.velocidad },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.arrayBuffer();
}

export type VozDisponible = { id: string; nombre: string; detalle: string; muestra: string };

/**
 * Voces de la biblioteca de ElevenLabs del kiosko, para que la empresa elija la suya en el panel.
 * Lista vacía si no hay clave o si la clave no tiene permiso para leer las voces (entonces el panel
 * deja escribir el ID a mano).
 */
export async function listarVoces(): Promise<VozDisponible[]> {
  if (!env("ELEVENLABS_API_KEY")) return [];
  try {
    const res = await fetch(`${EL}/voices`, { headers: { "xi-api-key": env("ELEVENLABS_API_KEY") }, signal: AbortSignal.timeout(10000), cache: "no-store" });
    if (!res.ok) return [];
    const j = (await res.json()) as { voices?: { voice_id?: string; name?: string; preview_url?: string; labels?: Record<string, string> }[] };
    return (j.voices ?? [])
      .filter((v) => v.voice_id && v.name)
      .map((v) => ({
        id: String(v.voice_id),
        nombre: String(v.name),
        detalle: [v.labels?.gender, v.labels?.accent, v.labels?.age, v.labels?.description].filter(Boolean).join(" · "),
        muestra: v.preview_url ?? "",
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  } catch {
    return [];
  }
}

/** Quita marcas de ruido ("(música)", "[risas]") y descarta transcripciones vacías. */
export function limpiarTranscripcion(t: string) {
  const limpio = t.replace(/[\[(][^\])]*[\])]/g, " ").replace(/\s+/g, " ").trim();
  return /\p{L}{2,}/u.test(limpio) ? limpio : "";
}

/**
 * Pasa la voz del cliente a texto. `vocabulario` (los productos de la cuenta) ayuda a reconocer
 * sus nombres; `idioma` es el de la cuenta, o undefined para que el motor lo detecte.
 */
export async function transcribir(audio: Blob, vocabulario: string[], idioma?: string): Promise<{ texto: string; proveedor: string }> {
  const cfg = configVoz();
  const errores: string[] = [];
  if (cfg.stt === "elevenlabs") {
    try {
      const f = new FormData();
      f.append("model_id", env("ELEVENLABS_STT_MODEL", "scribe_v1"));
      if (idioma) f.append("language_code", idioma);
      f.append("tag_audio_events", "false");
      f.append("file", audio, "voz.webm");
      const res = await fetch(`${EL}/speech-to-text`, { method: "POST", headers: { "xi-api-key": env("ELEVENLABS_API_KEY") }, body: f, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`ElevenLabs STT ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const j = (await res.json()) as { text?: string };
      return { texto: limpiarTranscripcion(j.text ?? ""), proveedor: "elevenlabs" };
    } catch (e) {
      errores.push(String(e));
    }
  }
  if (env("GROQ_API_KEY")) {
    const f = new FormData();
    f.append("model", env("GROQ_STT_MODEL", "whisper-large-v3-turbo"));
    if (idioma) f.append("language", idioma);
    f.append("response_format", "json");
    f.append("temperature", "0");
    // el prompt orienta a Whisper hacia los productos de la cuenta
    if (vocabulario.length) f.append("prompt", `Pedido en un kiosko de autoservicio. Productos: ${vocabulario.join(", ")}.`.slice(0, 850));
    f.append("file", audio, "voz.webm");
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("GROQ_API_KEY")}` },
      body: f,
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const j = (await res.json()) as { text?: string };
      return { texto: limpiarTranscripcion(j.text ?? ""), proveedor: "groq" };
    }
    errores.push(`Groq STT ${res.status}`);
  }
  throw new Error(errores.join(" | ") || "Sin proveedor de transcripción");
}
