"use client";
// Pulso de la voz: cuánto "suena" el asistente y cuánto habla el cliente, de 0 a 1.
// El orbe lo lee en cada fotograma (sin re-renderizar React) para moverse con la voz.
//
// Dos fuentes para la voz del asistente:
//  1. Audio (ElevenLabs): amplitud real con un AnalyserNode de Web Audio.
//  2. Texto (voz del navegador): speechSynthesis no expone su audio, así que se avanza por el
//     texto a la velocidad estimada de habla y se resincroniza con cada evento `boundary`.

export const pulso = {
  /** voz del asistente */
  voz: 0,
  /** micrófono del cliente mientras escucha */
  mic: 0,
};

let raf = 0;
let fuente: "texto" | "audio" | null = null;

// --- fuente audio ---
let analizador: AnalyserNode | null = null;
let datos: Uint8Array<ArrayBuffer> | null = null;

function pasoAudio() {
  if (!analizador || !datos) return;
  analizador.getByteTimeDomainData(datos);
  let suma = 0;
  for (let k = 0; k < datos.length; k++) {
    const x = (datos[k] - 128) / 128;
    suma += x * x;
  }
  pulso.voz = Math.min(1, Math.sqrt(suma / datos.length) * 5.5);
  raf = requestAnimationFrame(pasoAudio);
}

export function iniciarPulsoAudio(nodo: AnalyserNode) {
  detenerPulso();
  fuente = "audio";
  analizador = nodo;
  datos = new Uint8Array(new ArrayBuffer(nodo.fftSize));
  raf = requestAnimationFrame(pasoAudio);
}

// --- fuente texto ---
let texto = "";
let base = 0; // índice de carácter en el que se resincronizó
let tBase = 0;
let charsPorMs = 0.0145;
const VOCALES = /[aeiouáéíóúüàèìòùâêôãõ]/i;

function pasoTexto() {
  const pos = base + (performance.now() - tBase) * charsPorMs;
  const i = Math.floor(pos);
  let nivel = 0;
  if (i < texto.length) {
    const c = texto[i];
    // sube y baja dentro de cada letra: las vocales suenan, las pausas callan
    const env = Math.sin(Math.min(1, (pos - i) * 1.15) * Math.PI);
    if (VOCALES.test(c)) nivel = 0.5 + 0.4 * env;
    else if (/\p{L}/u.test(c)) nivel = 0.22 + 0.12 * env;
  }
  pulso.voz = nivel;
  raf = requestAnimationFrame(pasoTexto);
}

export function iniciarPulsoTexto(t: string, velocidad = 1) {
  detenerPulso();
  fuente = "texto";
  texto = t;
  base = 0;
  tBase = performance.now();
  charsPorMs = 0.0145 * velocidad;
  raf = requestAnimationFrame(pasoTexto);
}

/** Llamar desde utterance.onboundary para corregir la deriva. */
export function resincronizarPulso(indice: number) {
  if (fuente !== "texto") return;
  base = indice;
  tBase = performance.now();
}

export function detenerPulso() {
  cancelAnimationFrame(raf);
  fuente = null;
  analizador = null;
  pulso.voz = 0;
}
