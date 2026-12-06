// Voces entre las que la empresa puede elegir la de su kiosko, para el panel de ANA.
import { paraPanel, permisoPanel, esRespuesta, sesionDePanel } from "@/lib/ana/peticion";
import { configVoz, listarVoces, vozPorDefecto } from "@/lib/vozServidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const OPTIONS = permisoPanel;

export async function GET(req: Request) {
  const sesion = await sesionDePanel(req);
  if (esRespuesta(sesion)) return sesion;
  const motor = configVoz().tts;
  // motor "navegador": este kiosko no tiene ElevenLabs y habla con la voz del equipo donde se abre
  return paraPanel({ motor, voces: motor === "elevenlabs" ? await listarVoces() : [], porDefecto: vozPorDefecto() });
}
