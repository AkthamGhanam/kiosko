// Turno de conversación de la asesora en el servidor: LLM con herramientas visuales y, si no hay
// LLM o tarda demasiado, el intérprete local. Solo se importa desde rutas de API (lee claves).
import type { Perfil } from "../ana/perfil";
import { completar, proveedoresActivos, type MensajeLLM } from "../llm";
import { DEFINICIONES_UI, ejecutarUI } from "./herramientas";
import { responderLocal } from "./local";
import { promptAsesora } from "./prompt";
import type { LlamadaUI, MensajeHistorial, ProductoVista, RespuestaTurno, VistaCatalogo } from "./tipos";

/** Presupuesto del turno: en un kiosko, 2,5 s de silencio ya se sienten como un fallo. */
const TIMEOUT_LLM_MS = 4500;
const MAX_PASOS = 3;

export async function turnoAsesora(
  mensaje: string,
  historial: MensajeHistorial[],
  vista: VistaCatalogo,
  datos: { perfil: Perfil; catalogo: ProductoVista[] },
): Promise<RespuestaTurno> {
  const { perfil, catalogo } = datos;
  for (const p of proveedoresActivos()) {
    let v = vista;
    let finalizar = false;
    const usadas: string[] = [];
    try {
      const mensajes: MensajeLLM[] = [
        { role: "system", content: promptAsesora(perfil, catalogo, vista) },
        ...historial.slice(-10).map((m) => ({ role: m.rol === "cliente" ? ("user" as const) : ("assistant" as const), content: m.texto })),
        { role: "user", content: mensaje },
      ];
      for (let paso = 0; paso < MAX_PASOS; paso++) {
        const r = await completar(p, mensajes, DEFINICIONES_UI as unknown as unknown[], { timeoutMs: TIMEOUT_LLM_MS });
        if (!r.tool_calls) {
          const texto = (r.content ?? "").trim();
          if (texto) return { texto, vista: v, finalizar, herramientas: usadas, proveedor: p.id };
          break;
        }
        mensajes.push({ role: "assistant", content: r.content ?? null, tool_calls: r.tool_calls });
        for (const call of r.tool_calls) {
          let argumentos: Record<string, unknown> = {};
          try {
            argumentos = JSON.parse(call.function.arguments || "{}");
          } catch {
            /* argumentos ilegibles: la validación lo reporta al modelo */
          }
          const res = ejecutarUI(catalogo, v, { nombre: call.function.name, argumentos } as LlamadaUI);
          v = res.vista;
          finalizar ||= res.finalizar;
          usadas.push(call.function.name);
          mensajes.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(res.paraModelo) });
        }
      }
      // el modelo usó herramientas pero no dijo nada: frase breve sobre la vista final
      if (usadas.length) return { texto: finalizar ? "¡Gracias por venir!" : "Mira, aquí lo tienes.", vista: v, finalizar, herramientas: usadas, proveedor: p.id };
    } catch (e) {
      console.warn(`[asesora] ${p.id} falló:`, (e as Error).message);
    }
  }
  return responderLocal(mensaje, catalogo, vista, historial.length === 0);
}
