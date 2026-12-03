"use client";
// Entrada y salida de voz de la asesora en el navegador, detrás de dos interfaces pequeñas
// (Oido, Voz) para cambiar de motor sin tocar la máquina de estados ni la escena.
//
// Prototipo: Web Speech API (Chrome/Edge) para escuchar; para hablar, ElevenLabs por /api/tts
// si la cuenta tiene sesión y clave, o la voz del navegador. Producción: ver docs/asesora/ARQUITECTURA.md
// (STT en streaming con VAD local y TTS en streaming con tiempos por carácter).
import { textoParaVoz } from "../vozTexto";
import { boca, estimar } from "./visemas";

export type OyenteVoz = {
  onVoz: () => void;
  onParcial: (texto: string) => void;
  onFrase: (texto: string) => void;
  onPerdida: () => void;
};

export interface Oido {
  readonly disponible: boolean;
  iniciar(o: OyenteVoz): void;
  /** cierra el micrófono mientras la asesora habla (semidúplex: sin AEC se escucharía a sí misma) */
  pausar(): void;
  reanudar(): void;
  detener(): void;
}

export interface Voz {
  decir(texto: string): Promise<void>;
  callar(): void;
}

// ---------------------------------------------------------------- escuchar

type Reconocimiento = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  abort(): void;
  onspeechstart: (() => void) | null;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

export class OidoNavegador implements Oido {
  private rec: Reconocimiento | null = null;
  private activo = false;
  private pausado = false;
  private oyente: OyenteVoz | null = null;
  private huboFrase = false;
  readonly disponible: boolean;

  constructor(private idioma = "es-419") {
    const w = globalThis as unknown as { SpeechRecognition?: new () => Reconocimiento; webkitSpeechRecognition?: new () => Reconocimiento };
    const Clase = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    this.disponible = Boolean(Clase);
    if (!Clase) return;
    const rec = new Clase();
    rec.lang = idioma;
    rec.continuous = false; // una frase por sesión de reconocimiento: el final de frase lo marca el motor
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onspeechstart = () => this.oyente?.onVoz();
    rec.onresult = (e) => {
      let parcial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          this.huboFrase = true;
          this.oyente?.onFrase(r[0].transcript);
        } else parcial += r[0].transcript;
      }
      if (parcial) this.oyente?.onParcial(parcial);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        console.error("[asesora] micrófono bloqueado: el kiosko debe lanzarse con permiso de micrófono (ver docs/asesora)");
        this.activo = false;
      }
    };
    rec.onend = () => {
      if (!this.huboFrase) this.oyente?.onPerdida();
      this.huboFrase = false;
      // escucha continua: se vuelve a abrir solo, salvo que esté pausado o detenido
      if (this.activo && !this.pausado) setTimeout(() => this.abrir(), 120);
    };
    this.rec = rec;
  }

  private abrir() {
    if (!this.rec || !this.activo || this.pausado) return;
    try {
      this.rec.start();
    } catch {
      /* ya estaba abierto */
    }
  }

  iniciar(o: OyenteVoz) {
    this.oyente = o;
    this.activo = true;
    this.pausado = false;
    this.abrir();
  }
  pausar() {
    this.pausado = true;
    this.rec?.abort();
  }
  reanudar() {
    if (!this.pausado) return;
    this.pausado = false;
    this.abrir();
  }
  detener() {
    this.activo = false;
    this.rec?.abort();
  }
}

/** Para pruebas y para el campo de texto de desarrollo (?teclado=1): las frases llegan escritas. */
export class OidoManual implements Oido {
  readonly disponible = true;
  private oyente: OyenteVoz | null = null;
  iniciar(o: OyenteVoz) {
    this.oyente = o;
  }
  pausar() {}
  reanudar() {}
  detener() {}
  escribir(texto: string) {
    this.oyente?.onVoz();
    this.oyente?.onFrase(texto);
  }
}

// ---------------------------------------------------------------- hablar

/** Voz del navegador. Sin tiempos reales: visemas estimados, re-sincronizados en cada palabra. */
export class VozNavegador implements Voz {
  private velocidad = 1.05;
  constructor(private idioma = "es") {}

  decir(escrito: string): Promise<void> {
    // "$89.90" → "89 dólares con 90": lo mismo que hace el servidor antes de ElevenLabs
    const texto = textoParaVoz(escrito, this.idioma);
    const ss = globalThis.speechSynthesis;
    if (!ss) return this.simular(texto);
    ss.cancel();
    return new Promise((fin) => {
      const u = new SpeechSynthesisUtterance(texto);
      const voces = ss.getVoices().filter((v) => v.lang.toLowerCase().startsWith(this.idioma));
      u.voice = voces.find((v) => /natural|online|google/i.test(v.name)) ?? voces[0] ?? null;
      u.lang = u.voice?.lang ?? this.idioma;
      u.rate = this.velocidad;
      const marcas = estimar(texto, this.velocidad);
      const duracion = marcas.at(-1)?.t ?? 2;
      let terminado = false;
      const cerrar = () => {
        if (terminado) return;
        terminado = true;
        boca.inicio = null;
        clearTimeout(seguro);
        fin();
      };
      // Chrome a veces no emite onend: se cierra por tiempo para que la máquina no se quede colgada
      const seguro = setTimeout(cerrar, (duracion + 4) * 1000);
      u.onstart = () => {
        boca.marcas = marcas;
        boca.inicio = performance.now() / 1000;
      };
      u.onboundary = (e) => {
        // re-sincroniza la estimación con la palabra que el motor está diciendo de verdad
        const tEstimado = estimar(texto.slice(0, e.charIndex), this.velocidad).at(-1)?.t ?? 0;
        boca.inicio = performance.now() / 1000 - tEstimado;
      };
      u.onend = cerrar;
      u.onerror = cerrar;
      ss.speak(u);
    });
  }

  /** Sin síntesis disponible (navegador sin voces, pruebas): mueve la boca el tiempo estimado. */
  private simular(texto: string) {
    const marcas = estimar(texto);
    boca.marcas = marcas;
    boca.inicio = performance.now() / 1000;
    return new Promise<void>((fin) =>
      setTimeout(() => {
        boca.inicio = null;
        fin();
      }, (marcas.at(-1)?.t ?? 1) * 1000),
    );
  }

  callar() {
    globalThis.speechSynthesis?.cancel();
    boca.inicio = null;
  }
}

/**
 * Voz de ElevenLabs por /api/tts (ruta existente del kiosko). La línea de visemas estimada se
 * estira a la duración real del audio, y el volumen (AnalyserNode) modula la apertura.
 * Si falla, cae a la voz del navegador para no dejar a la asesora muda.
 */
export class VozServidor implements Voz {
  private ctx: AudioContext | null = null;
  private fuente: AudioBufferSourceNode | null = null;
  private raf = 0;
  private respaldo: VozNavegador;
  constructor(idioma = "es") {
    this.respaldo = new VozNavegador(idioma);
  }

  async decir(texto: string): Promise<void> {
    try {
      const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto }) });
      if (!res.ok) throw new Error(String(res.status));
      this.ctx ??= new AudioContext();
      await this.ctx.resume();
      const buffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
      const analizador = this.ctx.createAnalyser();
      analizador.fftSize = 512;
      const datos = new Uint8Array(analizador.fftSize);
      const fuente = this.ctx.createBufferSource();
      fuente.buffer = buffer;
      fuente.connect(analizador).connect(this.ctx.destination);
      this.fuente = fuente;

      const base = estimar(texto);
      const escala = buffer.duration / Math.max(0.1, base.at(-1)?.t ?? 1);
      boca.marcas = base.map((m) => ({ t: m.t * escala, v: m.v }));
      const medir = () => {
        analizador.getByteTimeDomainData(datos);
        let suma = 0;
        for (const x of datos) suma += ((x - 128) / 128) ** 2;
        boca.volumen = Math.min(1, Math.sqrt(suma / datos.length) * 4);
        this.raf = requestAnimationFrame(medir);
      };
      return await new Promise<void>((fin) => {
        fuente.onended = () => {
          cancelAnimationFrame(this.raf);
          boca.inicio = null;
          boca.volumen = 0;
          fin();
        };
        boca.inicio = performance.now() / 1000;
        fuente.start();
        medir();
      });
    } catch {
      return this.respaldo.decir(texto);
    }
  }

  callar() {
    try {
      this.fuente?.stop();
    } catch {
      /* ya terminó */
    }
    cancelAnimationFrame(this.raf);
    this.respaldo.callar();
    boca.inicio = null;
    boca.volumen = 0;
  }
}
