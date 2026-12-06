"use client";
// Conecta la máquina de estados con el mundo: micrófono, voz, cerebro (servidor o local) y
// vigilante de inactividad. Reacciona a los cambios de estado; la escena 3D solo los lee.
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { CATALOGO_DEMO, PERFIL_DEMO_NOMBRE } from "./demo";
import { responderLocal } from "./local";
import { almacen, enviar, type Estado } from "./maquina";
import { POLITICA, sinSensor, vigilar, type SensorPresencia } from "./presencia";
import type { MensajeHistorial, ProductoVista, RespuestaTurno, VistaCatalogo } from "./tipos";
import { OidoManual, OidoNavegador, VozNavegador, VozServidor, type Oido, type Voz } from "./voz";

export type Datos = {
  modo: "cargando" | "demo" | "cuenta";
  asesora: string;
  empresa: string;
  idioma: string;
  catalogo: ProductoVista[];
};

export const datos = createStore<Datos>()(() => ({ modo: "cargando", asesora: PERFIL_DEMO_NOMBRE, empresa: "", idioma: "es", catalogo: [] }));
export const useDatos = <T,>(sel: (d: Datos) => T) => useStore(datos, sel);

type Opciones = { demo: boolean; teclado: boolean; sensor?: SensorPresencia };

async function cargar(demo: boolean) {
  if (!demo) {
    try {
      const r = await fetch("/api/asesora", { cache: "no-store" });
      if (r.ok) {
        const j = (await r.json()) as Omit<Datos, "modo">;
        datos.setState({ ...j, modo: "cuenta" });
        return;
      }
    } catch {
      /* sin servidor: demo */
    }
    console.info("[asesora] sin sesión de ANA: modo demo con catálogo de ejemplo");
  }
  datos.setState({ modo: "demo", asesora: PERFIL_DEMO_NOMBRE, empresa: "Tienda demo", idioma: "es", catalogo: CATALOGO_DEMO });
}

async function cerebro(mensaje: string, historial: MensajeHistorial[], vista: VistaCatalogo, señal: AbortSignal): Promise<RespuestaTurno> {
  const d = datos.getState();
  if (d.modo === "cuenta") {
    try {
      const r = await fetch("/api/asesora", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mensaje, historial, vista }),
        signal: señal,
      });
      if (r.ok) return (await r.json()) as RespuestaTurno;
    } catch (e) {
      if (señal.aborted) throw e;
    }
  }
  // demo o servidor caído: el intérprete local responde en el navegador (latencia simulada breve)
  await new Promise((r) => setTimeout(r, 350));
  return responderLocal(mensaje, d.catalogo, vista, historial.length === 0);
}

/** Arranca el kiosko. Devuelve la función para apagarlo (desmontar la página). */
export function arrancar(o: Opciones): { apagar: () => void; oidoManual: OidoManual | null } {
  let oido: Oido;
  let oidoManual: OidoManual | null = null;
  let voz: Voz = new VozNavegador();
  let pedido: AbortController | null = null;
  let ausenteDesde: number | null = null;

  const navegador = new OidoNavegador();
  if (o.teclado || !navegador.disponible) {
    oidoManual = new OidoManual();
    oido = oidoManual;
    if (!navegador.disponible) console.warn("[asesora] este navegador no reconoce voz: usa Chrome o Edge, o ?teclado=1");
  } else oido = navegador;

  cargar(o.demo).then(() => {
    const d = datos.getState();
    voz = d.modo === "cuenta" ? new VozServidor(d.idioma) : new VozNavegador(d.idioma);
    oido.iniciar({
      onVoz: () => enviar({ tipo: "VOZ_DETECTADA", ahora: Date.now() }),
      onParcial: (texto) => enviar({ tipo: "PARCIAL", texto, ahora: Date.now() }),
      onFrase: (texto) => enviar({ tipo: "FRASE", texto, ahora: Date.now() }),
      onPerdida: () => enviar({ tipo: "VOZ_PERDIDA" }),
    });
  });

  // reacciones a la máquina: cada cambio de región dispara su efecto, una sola vez
  const desuscribir = almacen.subscribe((s: Estado, antes: Estado) => {
    if (s.voz === "PROCESANDO" && (antes.voz !== "PROCESANDO" || s.turno !== antes.turno)) {
      oido.pausar();
      pedido?.abort();
      pedido = new AbortController();
      const turno = s.turno;
      const ultimo = s.historial.at(-1)?.texto ?? "";
      cerebro(ultimo, s.historial.slice(0, -1), s.vista, pedido.signal)
        .then((respuesta) => enviar({ tipo: "RESPUESTA", turno, respuesta }))
        .catch(() => {
          /* abortado por reinicio */
        });
    }
    if (s.voz === "HABLANDO" && (antes.voz !== "HABLANDO" || s.dicho !== antes.dicho) && s.dicho) {
      oido.pausar();
      voz.decir(s.dicho).then(() => {
        // solo si sigue siendo la misma frase (un reinicio pudo cortarla)
        if (almacen.getState().voz === "HABLANDO" && almacen.getState().dicho === s.dicho) enviar({ tipo: "HABLA_FIN" });
      });
    }
    if (s.voz === "REPOSO" && antes.voz !== "REPOSO") oido.reanudar();
    if (s.sesion === "ESPERANDO" && antes.sesion !== "ESPERANDO") {
      // reinicio: nada de la conversación anterior sobrevive
      pedido?.abort();
      voz.callar();
      oido.reanudar();
    }
  });

  const sensor = o.sensor ?? sinSensor;
  const dejarSensor = sensor.escuchar((hay) => {
    ausenteDesde = hay ? null : Date.now();
    if (!hay) return;
    enviar({ tipo: "PRESENCIA", ahora: Date.now() });
    // alguien se acercó y nadie habla todavía: la asesora toma la iniciativa (una sola vez)
    const s = almacen.getState();
    if (s.sesion === "ESPERANDO" && s.voz === "REPOSO") enviar({ tipo: "DECIR", texto: "¡Hola! Dime qué buscas y te lo muestro." });
  });

  const reloj = setInterval(() => {
    const accion = vigilar(almacen.getState(), Date.now(), ausenteDesde, POLITICA);
    if (!accion?.evento) return;
    enviar(accion.evento);
    if (accion.decir) enviar({ tipo: "DECIR", texto: accion.decir });
  }, 1000);

  return {
    oidoManual,
    apagar: () => {
      clearInterval(reloj);
      desuscribir();
      dejarSensor();
      pedido?.abort();
      voz.callar();
      oido.detener();
      enviar({ tipo: "REINICIAR" });
    },
  };
}
