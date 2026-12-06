"use client";
// Voz del asistente: hablar y escuchar, en el idioma de la cuenta.
// Interfaz `MotorVoz` para poder cambiar Web Speech por una TTS de mejor calidad
// (ElevenLabs, Azure, Piper...) sin tocar el resto: basta con otra implementación
// que reproduzca audio y llame a iniciarPulsoAudio(analizador).
import { detenerPulso, iniciarPulsoAudio, iniciarPulsoTexto, resincronizarPulso } from "./pulso";
import { api } from "./api";
import { textoParaVoz } from "../vozTexto";
import type { Idioma } from "../ana/perfil";

export interface MotorVoz {
  hablar(texto: string): Promise<void>;
  callar(): void;
}

// Idioma de la cuenta con la sesión abierta. "auto" = el del equipo.
let idioma: Idioma = "es";
export function fijarIdioma(i: Idioma) {
  idioma = i;
}
// Velocidad que la empresa eligió para su kiosko (0 = la normal). ElevenLabs la aplica en el servidor;
// aquí solo cuenta para la voz del navegador, en la misma proporción.
let velocidad = 0;
export function fijarVelocidad(v: number) {
  velocidad = v;
}
const VELOCIDAD_NORMAL = 1.15;
const prefijo = () => (idioma === "auto" ? (typeof navigator !== "undefined" ? navigator.language.slice(0, 2).toLowerCase() : "es") : idioma);
/** Región para el reconocimiento de voz del navegador: la del equipo si coincide con el idioma. */
function locale() {
  const p = prefijo();
  const delEquipo = typeof navigator !== "undefined" ? navigator.language : "";
  if (delEquipo.toLowerCase().startsWith(p) && delEquipo.includes("-")) return delEquipo;
  return ({ es: "es-US", en: "en-US", pt: "pt-BR" } as Record<string, string>)[p] ?? p;
}

function puntuarVoz(v: SpeechSynthesisVoice): number {
  const lang = v.lang.toLowerCase().replace("_", "-");
  if (!lang.startsWith(prefijo())) return -1;
  let p = 1;
  if (lang === locale().toLowerCase()) p += 4;
  if (/natural|neural|online|premium|enhanced/i.test(v.name)) p += 3;
  if (v.localService) p += 1;
  return p;
}

function elegirVoz(): SpeechSynthesisVoice | null {
  const voces = speechSynthesis.getVoices();
  const orden = voces.map((v) => [puntuarVoz(v), v] as const).filter(([p]) => p >= 0).sort((a, b) => b[0] - a[0]);
  return orden[0]?.[1] ?? null;
}

export class VozNavegador implements MotorVoz {
  private voz: SpeechSynthesisVoice | null = null;
  private idiomaDeLaVoz = "";
  constructor() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    speechSynthesis.onvoiceschanged = () => (this.idiomaDeLaVoz = "");
  }

  hablar(texto: string): Promise<void> {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve();
    speechSynthesis.cancel();
    if (this.idiomaDeLaVoz !== prefijo()) {
      this.voz = elegirVoz();
      this.idiomaDeLaVoz = prefijo();
    }
    const limpio = textoParaVoz(texto, prefijo());
    // Chrome corta frases largas: se hablan por oraciones
    const partes = limpio.match(/[^.!?¿¡]+[.!?]*|[¿¡][^?!]+[?!]/g)?.map((s) => s.trim()).filter(Boolean) ?? [limpio];
    return new Promise((resolve) => {
      let i = 0;
      const siguiente = () => {
        if (i >= partes.length) {
          detenerPulso();
          resolve();
          return;
        }
        const parte = partes[i++];
        const u = new SpeechSynthesisUtterance(parte);
        u.lang = this.voz?.lang ?? locale();
        if (this.voz) u.voice = this.voz;
        u.rate = Math.min(1.6, Math.max(0.6, 1.08 * ((velocidad || VELOCIDAD_NORMAL) / VELOCIDAD_NORMAL)));
        u.onstart = () => iniciarPulsoTexto(parte, u.rate);
        u.onboundary = (e) => resincronizarPulso(e.charIndex);
        u.onend = () => {
          detenerPulso();
          setTimeout(siguiente, 60);
        };
        u.onerror = () => {
          detenerPulso();
          siguiente();
        };
        speechSynthesis.speak(u);
      };
      siguiente();
      // seguro: si el navegador nunca dispara onend, no nos quedamos colgados
      setTimeout(() => resolve(), 1500 + limpio.length * 110);
    });
  }

  callar() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) speechSynthesis.cancel();
    detenerPulso();
  }
}

// ---------- audio compartido ----------
let ctxAudio: AudioContext | null = null;
/** Crear (o reanudar) dentro de un toque del cliente: los navegadores lo exigen. */
export function audioCtx(): AudioContext | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  if (!ctxAudio) ctxAudio = new AudioContext();
  if (ctxAudio.state === "suspended") void ctxAudio.resume();
  return ctxAudio;
}

/** Voz de ElevenLabs (vía /api/tts). Si falla, habla el navegador para no quedarse muda. */
export class VozElevenLabs implements MotorVoz {
  private respaldo = new VozNavegador();
  private fuente: AudioBufferSourceNode | null = null;
  private turno = 0;
  private cache = new Map<string, Promise<AudioBuffer>>();

  constructor() {
    audioCtx();
  }

  private pedir(texto: string): Promise<AudioBuffer> {
    const enCache = this.cache.get(texto);
    if (enCache) return enCache;
    const p = (async () => {
      const ctx = audioCtx();
      if (!ctx) throw new Error("sin AudioContext");
      const res = await api("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto }) });
      if (!res.ok) throw new Error(`tts ${res.status}`);
      return ctx.decodeAudioData(await res.arrayBuffer());
    })();
    if (this.cache.size > 30) this.cache.clear();
    this.cache.set(texto, p);
    p.catch(() => this.cache.delete(texto));
    return p;
  }

  /** Genera de antemano frases fijas (saludo) para que salgan sin espera. */
  precargar(texto: string) {
    void this.pedir(texto).catch(() => {});
  }

  async hablar(texto: string): Promise<void> {
    this.callar();
    const miTurno = ++this.turno;
    const ctx = audioCtx();
    let buf: AudioBuffer;
    try {
      if (!ctx) throw new Error("sin AudioContext");
      buf = await this.pedir(texto);
    } catch (e) {
      console.warn("[voz] ElevenLabs no respondió, uso la voz del navegador", e);
      if (miTurno !== this.turno) return;
      return this.respaldo.hablar(texto);
    }
    if (miTurno !== this.turno || !ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    an.connect(ctx.destination);
    this.fuente = src;
    iniciarPulsoAudio(an);
    return new Promise((resolve) => {
      src.onended = () => {
        if (this.fuente === src) {
          this.fuente = null;
          detenerPulso();
        }
        resolve();
      };
      src.start(ctx.currentTime + 0.03);
    });
  }

  callar() {
    this.turno++;
    this.respaldo.callar();
    if (this.fuente) {
      const f = this.fuente;
      this.fuente = null;
      try {
        f.stop();
      } catch {
        /* ya terminó */
      }
    }
    detenerPulso();
  }
}

// ---------- escuchar ----------
type Reconocedor = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

export function microfonoSoportado() {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function escuchar(opts: { onParcial: (t: string) => void; onFinal: (t: string) => void; onFin: () => void; onError: (e: string) => void }) {
  const w = window as unknown as Record<string, new () => Reconocedor>;
  const Clase = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Clase) {
    opts.onError("no_soportado");
    opts.onFin();
    return () => {};
  }
  const r = new Clase();
  r.lang = locale();
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  let final = "";
  r.onresult = (e) => {
    let parcial = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) final += res[0].transcript;
      else parcial += res[0].transcript;
    }
    opts.onParcial((final + " " + parcial).trim());
  };
  r.onerror = (e) => opts.onError(e.error);
  r.onend = () => {
    if (final.trim()) opts.onFinal(final.trim());
    opts.onFin();
  };
  r.start();
  return () => r.stop();
}

// ---------- escuchar con grabación (ElevenLabs Scribe / Groq Whisper) ----------
export function grabacionSoportada() {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && "MediaRecorder" in window;
}

let flujoMic: MediaStream | null = null;
async function microfono() {
  if (flujoMic && flujoMic.getAudioTracks().some((t) => t.readyState === "live")) return flujoMic;
  flujoMic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  return flujoMic;
}

/**
 * Graba hasta que el cliente deja de hablar (detección de silencio) y manda el audio
 * a /api/stt. `onNivel` recibe 0..1 para animar la onda.
 */
export function escucharGrabando(opts: {
  onNivel: (n: number) => void;
  onHablando: () => void;
  onProcesando: () => void;
  onFinal: (t: string) => void;
  onFin: () => void;
  onError: (e: string) => void;
}) {
  let cancelado = false;
  let parar: () => void = () => {
    cancelado = true;
  };
  (async () => {
    let flujo: MediaStream;
    try {
      flujo = await microfono();
    } catch (e) {
      opts.onError((e as DOMException)?.name === "NotAllowedError" ? "not-allowed" : "no_soportado");
      opts.onFin();
      return;
    }
    if (cancelado) return opts.onFin();
    const ctx = audioCtx();
    const tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(flujo, tipo ? { mimeType: tipo } : undefined);
    const trozos: Blob[] = [];
    let habló = false;
    let ultimaVoz = performance.now();
    const t0 = performance.now();
    let raf = 0;
    let an: AnalyserNode | null = null;
    let nodo: MediaStreamAudioSourceNode | null = null;
    if (ctx) {
      nodo = ctx.createMediaStreamSource(flujo);
      an = ctx.createAnalyser();
      an.fftSize = 1024;
      nodo.connect(an);
    }
    const buf = new Uint8Array(new ArrayBuffer(1024));
    // Ruido del entorno: se mide al empezar y se sigue ajustando mientras nadie habla,
    // así en una tienda con música o gente conversando no se queda grabando para siempre.
    let ruido = 0.01;
    let vozMs = 0; // tiempo acumulado por encima del umbral (descarta golpes y ruidos cortos)
    let ultimo = performance.now();
    const vigilar = () => {
      const ahora = performance.now();
      const dt = ahora - ultimo;
      ultimo = ahora;
      if (an) {
        an.getByteTimeDomainData(buf);
        let s = 0;
        for (let i = 0; i < buf.length; i++) {
          const x = (buf[i] - 128) / 128;
          s += x * x;
        }
        const rms = Math.sqrt(s / buf.length);
        const umbral = Math.max(0.018, ruido * 2.2);
        opts.onNivel(Math.min(1, rms * 8));
        if (rms > umbral) {
          vozMs += dt;
          if (vozMs > 250) {
            if (!habló) opts.onHablando();
            habló = true;
            ultimaVoz = ahora;
          }
        } else {
          vozMs = Math.max(0, vozMs - dt * 0.5);
          // promedio lento del fondo (solo con silencio relativo)
          ruido = ahora - t0 < 500 ? Math.max(ruido, rms) : ruido * 0.98 + rms * 0.02;
          if (habló && rms > umbral * 0.7) ultimaVoz = ahora; // final de palabra suave
        }
      } else if (ahora - t0 > 300) {
        habló = true; // sin analizador: se graba un tramo fijo
      }
      const silencio = ahora - ultimaVoz;
      if ((habló && silencio > 800) || ahora - t0 > 12000 || (!habló && ahora - t0 > 7000)) return terminar();
      raf = requestAnimationFrame(vigilar);
    };
    const terminar = () => {
      cancelAnimationFrame(raf);
      if (rec.state !== "inactive") rec.stop();
    };
    parar = terminar;
    rec.ondataavailable = (e) => e.data.size && trozos.push(e.data);
    rec.onstop = async () => {
      nodo?.disconnect();
      opts.onNivel(0);
      if (cancelado || !habló || !trozos.length) return opts.onFin();
      opts.onProcesando();
      try {
        const f = new FormData();
        f.append("audio", new Blob(trozos, { type: rec.mimeType || "audio/webm" }), "voz.webm");
        const res = await api("/api/stt", { method: "POST", body: f });
        const j = res.ok ? await res.json() : null;
        if (j?.texto) opts.onFinal(j.texto);
        else if (!res.ok) opts.onError("stt");
      } catch {
        opts.onError("stt");
      }
      opts.onFin();
    };
    rec.start(250);
    raf = requestAnimationFrame(vigilar);
  })();
  return () => parar();
}
