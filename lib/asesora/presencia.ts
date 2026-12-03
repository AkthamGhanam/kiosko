// Reinicio por inactividad y presencia. Corrige el fallo del kiosko actual: el siguiente cliente
// heredaba el pedido del anterior con el micrófono abierto. Aquí la sesión termina sola si nadie
// habla (con aviso previo) o si un sensor dice que la persona se fue.
//
// Política por defecto (ajustable):
//   ACTIVA y en reposo 20 s  → la asesora pregunta "¿Sigues ahí?" (sesion = COMPROBANDO)
//   10 s más sin respuesta   → reinicio: se borra la conversación, se cierra el catálogo, vuelve al centro
//   sensor sin persona 4 s   → reinicio directo (sin preguntar a una pantalla vacía)
import type { Estado, Evento } from "./maquina";

export type PoliticaInactividad = { avisoMs: number; cierreMs: number; ausenciaMs: number };
export const POLITICA: PoliticaInactividad = { avisoMs: 20_000, cierreMs: 10_000, ausenciaMs: 4_000 };

/**
 * Fuente de presencia. Por privacidad, el prototipo no usa cámara. En el tótem se recomienda un
 * sensor de presencia (radar mmWave o ToF) que solo dice "hay alguien a < 1,2 m", sin imagen.
 */
export interface SensorPresencia {
  escuchar(cb: (hay: boolean) => void): () => void;
}

/** Sin sensor: solo cuenta la voz. */
export const sinSensor: SensorPresencia = { escuchar: () => () => {} };

/** Desarrollo: la tecla P simula que llega o se va una persona. */
export const sensorTeclado: SensorPresencia = {
  escuchar(cb) {
    let hay = false;
    const f = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "p" || (e.target as HTMLElement)?.tagName === "INPUT") return;
      hay = !hay;
      cb(hay);
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  },
};

/** Sensor en el equipo del tótem que publica {"hay": true|false} por WebSocket local. */
export function sensorWebSocket(url = "ws://127.0.0.1:8765"): SensorPresencia {
  return {
    escuchar(cb) {
      let ws: WebSocket | null = null;
      let cerrado = false;
      const abrir = () => {
        ws = new WebSocket(url);
        ws.onmessage = (m) => {
          try {
            cb(Boolean(JSON.parse(String(m.data)).hay));
          } catch {
            /* mensaje ilegible */
          }
        };
        ws.onclose = () => !cerrado && setTimeout(abrir, 3000);
      };
      abrir();
      return () => {
        cerrado = true;
        ws?.close();
      };
    },
  };
}

export type AccionVigilante = { evento?: Evento; decir?: string } | null;

/** Decide qué hacer en este instante. Pura: se prueba avanzando un reloj falso. */
export function vigilar(s: Estado, ahora: number, ausenteDesde: number | null, p: PoliticaInactividad = POLITICA): AccionVigilante {
  if (s.sesion === "ESPERANDO") return null;
  if (ausenteDesde != null && ahora - ausenteDesde >= p.ausenciaMs) return { evento: { tipo: "REINICIAR" } };
  if (s.voz !== "REPOSO") return null; // nunca se corta a nadie mientras habla, ni a la asesora
  const quieto = ahora - s.ultimaActividad;
  if (s.sesion === "ACTIVA" && quieto >= p.avisoMs) return { evento: { tipo: "AVISO_INACTIVIDAD" }, decir: "¿Sigues ahí? Si necesitas algo, solo dímelo." };
  if (s.sesion === "COMPROBANDO" && quieto >= p.avisoMs + p.cierreMs) return { evento: { tipo: "REINICIAR" } };
  return null;
}
