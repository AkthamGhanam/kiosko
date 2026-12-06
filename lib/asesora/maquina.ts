// Máquina de estados de la asesora. Es un statechart con tres regiones paralelas, no una lista
// plana de estados: "estar hablando" y "tener el catálogo abierto" ocurren a la vez, así que
// CATALOG_VIEW no puede ser hermano de SPEAKING (se perdería uno de los dos).
//
//   sesion: ESPERANDO ─(frase)→ ACTIVA ─(silencio largo)→ COMPROBANDO ─(silencio)→ ESPERANDO
//                                  ▲────────────(frase)─────────┘
//   voz:    REPOSO ─(voz detectada)→ ESCUCHANDO ─(frase final)→ PROCESANDO ─(respuesta)→ HABLANDO ─(fin)→ REPOSO
//   vista:  CONVERSACION ⇄ CATALOGO   (solo cambia por herramientas: mostrar/ocultar/filtrar/enfocar)
//
// `transicion` es pura (se prueba sin navegador). El store de Zustand solo la envuelve.
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { VISTA_CERRADA, type MensajeHistorial, type RespuestaTurno, type VistaCatalogo } from "./tipos";

export type EstadoSesion = "ESPERANDO" | "ACTIVA" | "COMPROBANDO";
export type EstadoVoz = "REPOSO" | "ESCUCHANDO" | "PROCESANDO" | "HABLANDO";

export type Estado = {
  sesion: EstadoSesion;
  voz: EstadoVoz;
  vista: VistaCatalogo;
  historial: MensajeHistorial[];
  /** lo que el micrófono va entendiendo (no se muestra como texto: solo alimenta la onda) */
  parcial: string;
  /** frase que la asesora está diciendo ahora (subtítulo accesible) */
  dicho: string;
  /** turno en curso: una respuesta de un turno viejo se descarta */
  turno: number;
  /** la asesora se despidió: al terminar de hablar se reinicia */
  finalizarAlCallar: boolean;
  /** ms del último evento del cliente (voz o presencia), para el reloj de inactividad */
  ultimaActividad: number;
};

export type Evento =
  | { tipo: "VOZ_DETECTADA"; ahora: number }
  | { tipo: "PARCIAL"; texto: string; ahora: number }
  | { tipo: "VOZ_PERDIDA" }
  | { tipo: "FRASE"; texto: string; ahora: number }
  | { tipo: "RESPUESTA"; turno: number; respuesta: RespuestaTurno }
  | { tipo: "DECIR"; texto: string } // la asesora habla por iniciativa propia (saludo, "¿sigues ahí?")
  | { tipo: "HABLA_FIN" }
  | { tipo: "AVISO_INACTIVIDAD" }
  | { tipo: "PRESENCIA"; ahora: number }
  | { tipo: "REINICIAR" };

export const ESTADO_INICIAL: Estado = {
  sesion: "ESPERANDO",
  voz: "REPOSO",
  vista: VISTA_CERRADA,
  historial: [],
  parcial: "",
  dicho: "",
  turno: 0,
  finalizarAlCallar: false,
  ultimaActividad: 0,
};

const MAX_HISTORIAL = 20;
const conHistorial = (h: MensajeHistorial[], m: MensajeHistorial) => [...h, m].slice(-MAX_HISTORIAL);

export function transicion(s: Estado, e: Evento): Estado {
  switch (e.tipo) {
    case "VOZ_DETECTADA":
    case "PARCIAL":
      // mientras la asesora habla el micrófono está cerrado (semidúplex): no hay "barge-in" sin AEC
      if (s.voz === "HABLANDO" || s.voz === "PROCESANDO") return s;
      return { ...s, voz: "ESCUCHANDO", parcial: e.tipo === "PARCIAL" ? e.texto : s.parcial, ultimaActividad: e.ahora };

    case "VOZ_PERDIDA":
      return s.voz === "ESCUCHANDO" ? { ...s, voz: "REPOSO", parcial: "" } : s;

    case "FRASE": {
      if (s.voz === "HABLANDO" || s.voz === "PROCESANDO") return s;
      const texto = e.texto.trim();
      if (!texto) return { ...s, voz: "REPOSO", parcial: "" };
      return {
        ...s,
        sesion: "ACTIVA",
        voz: "PROCESANDO",
        parcial: "",
        turno: s.turno + 1,
        historial: conHistorial(s.historial, { rol: "cliente", texto }),
        ultimaActividad: e.ahora,
      };
    }

    case "RESPUESTA":
      if (e.turno !== s.turno || s.voz !== "PROCESANDO") return s; // respuesta vieja o sesión reiniciada
      return {
        ...s,
        voz: "HABLANDO",
        vista: e.respuesta.vista,
        dicho: e.respuesta.texto,
        finalizarAlCallar: e.respuesta.finalizar,
        historial: conHistorial(s.historial, { rol: "asesora", texto: e.respuesta.texto }),
      };

    case "DECIR":
      return { ...s, voz: "HABLANDO", dicho: e.texto, parcial: "" };

    case "HABLA_FIN":
      if (s.voz !== "HABLANDO") return s;
      if (s.finalizarAlCallar) return { ...ESTADO_INICIAL, turno: s.turno };
      return { ...s, voz: "REPOSO", dicho: "" };

    case "AVISO_INACTIVIDAD":
      if (s.sesion !== "ACTIVA" || s.voz !== "REPOSO") return s;
      return { ...s, sesion: "COMPROBANDO" };

    case "PRESENCIA":
      return { ...s, ultimaActividad: e.ahora };

    case "REINICIAR":
      // el número de turno no vuelve a 0: una respuesta en vuelo de la sesión anterior nunca coincide
      return { ...ESTADO_INICIAL, turno: s.turno };
  }
}

export const almacen = createStore<Estado & { enviar: (e: Evento) => void }>()((set) => ({
  ...ESTADO_INICIAL,
  enviar: (e) => set((s) => transicion(s, e)),
}));

export const enviar = (e: Evento) => almacen.getState().enviar(e);
export function useAsesora<T>(sel: (s: Estado) => T): T {
  return useStore(almacen, sel);
}
