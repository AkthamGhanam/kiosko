// Personalización del kiosko: lo que la empresa elige en su panel de ANA (Empresa → Kiosko) para
// que SU kiosko se vea, suene y hable a su manera, sin tocar al asistente del resto de sus canales.
// Cada apartado es independiente: el fondo, el personaje, la voz, la forma de hablar y los textos.
// Todo es opcional: lo que queda vacío usa lo del asistente general o el diseño neutro del kiosko.
//
// Se guarda en la base del kiosko, por cuenta (lib/personalizacionServidor.ts). Este archivo lo usan
// el servidor y el navegador: no debe importar módulos de Node.
import { z } from "zod";
import type { Idioma, Perfil } from "./ana/perfil";

const COLOR = /^#[0-9a-f]{6}$/i;
/** "#rrggbb" o "" (sin elegir). Cualquier otra cosa se descarta. */
const color = z.preprocess((v) => (typeof v === "string" && COLOR.test(v.trim()) ? v.trim().toLowerCase() : ""), z.string());
const texto = (max: number) => z.preprocess((v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : ""), z.string());
const parrafo = (max: number) => z.preprocess((v) => (typeof v === "string" ? v.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : ""), z.string());
const opcion = <const T extends string>(valores: readonly [T, ...T[]], defecto: T) => z.preprocess((v) => ((valores as readonly unknown[]).includes(v) ? v : defecto), z.enum(valores as [T, ...T[]]));
const numero = (min: number, max: number, defecto: number) =>
  z.preprocess((v) => {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defecto;
  }, z.number());
const bloque = <T extends z.ZodRawShape>(forma: T) => z.preprocess((v) => (v && typeof v === "object" ? v : {}), z.object(forma));

/** Velocidades de voz que admite ElevenLabs. 0 = la del kiosko. */
export const VELOCIDAD_MIN = 0.7;
export const VELOCIDAD_MAX = 1.2;

const Esquema = bloque({
  fondo: bloque({
    /** degradado: luz al centro · color: liso · imagen: la que subió la empresa */
    tipo: opcion(["degradado", "color", "imagen"], "degradado"),
    /** color base de la pantalla; de él salen los paneles y si el texto va claro u oscuro */
    color,
    /** segundo color del degradado (la luz detrás del personaje) */
    color2: color,
    /** versión de la imagen guardada ("" = no hay). La imagen va aparte, en /api/fondo. */
    imagen: texto(64),
    /** cuánto se oscurece la imagen para que el texto se lea (0 a 90 %) */
    velo: numero(0, 90, 55),
  }),
  /** color de los botones principales y de lo que resalta ("" = el del texto) */
  acento: color,
  personaje: bloque({
    /** orbe: esfera de partículas · avatar: personaje 3D · ninguno: solo el fondo */
    tipo: opcion(["orbe", "avatar", "ninguno"], "orbe"),
    /** color del orbe ("" = el del texto) */
    color,
    tamano: opcion(["pequeno", "normal", "grande"], "normal"),
    /** dirección de un modelo .vrm propio ("" = el personaje incluido) */
    modelo: z.preprocess((v) => (typeof v === "string" && /^https:\/\/\S+$/i.test(v.trim()) ? v.trim().slice(0, 400) : ""), z.string()),
  }),
  voz: bloque({
    /** voz de ElevenLabs ("" = la del kiosko) */
    id: z.preprocess((v) => (typeof v === "string" && /^[A-Za-z0-9_-]{6,60}$/.test(v.trim()) ? v.trim() : ""), z.string()),
    /** 0 = la del kiosko; si no, de 0.7 (lenta) a 1.2 (rápida) */
    velocidad: z.preprocess((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Math.min(VELOCIDAD_MAX, Math.max(VELOCIDAD_MIN, Math.round(n * 100) / 100)) : 0;
    }, z.number()),
  }),
  /** Cómo se comunica en el kiosko. Lo vacío se toma del asistente general. */
  habla: bloque({
    nombre: texto(30),
    idioma: opcion(["", "es", "en", "pt", "auto"], ""),
    tono: opcion(["", "Profesional", "Cercano", "Formal", "Entusiasta", "Directo"], ""),
    trato: opcion(["", "tu", "usted"], ""),
    /** breve: una frase corta · normal: hasta dos frases */
    largo: opcion(["breve", "normal"], "breve"),
    saludo: texto(160),
    /** lo que dice al cerrar el pedido, después del total */
    despedida: texto(160),
    /** indicaciones solo para el kiosko; se suman a las del asistente */
    indicaciones: parrafo(600),
  }),
  textos: bloque({
    /** bienvenida de la pantalla de inicio ("" = el nombre de la empresa) */
    titulo: texto(60),
    /** texto del botón de inicio ("" = "Toca para empezar") */
    empezar: texto(40),
    /** cómo pagar: sale en el comprobante ("" = pagar en caja con el número de orden) */
    pago: parrafo(500),
  }),
  /** cuándo se guardó por última vez (ISO) */
  actualizado: z.preprocess((v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null), z.string().nullable()),
});

export type Personalizacion = z.infer<typeof Esquema>;

/** Deja cualquier cosa (JSON guardado, cuerpo de una petición) como una personalización válida y completa. */
export function normalizar(valor: unknown): Personalizacion {
  return Esquema.parse(valor ?? {});
}

/** El kiosko tal como viene: diseño neutro y el asistente general de la cuenta. */
export const PERSONALIZACION_NEUTRA: Personalizacion = normalizar({});

export function personalizacionGuardada(json: string | null | undefined): Personalizacion {
  try {
    return normalizar(json ? JSON.parse(json) : {});
  } catch {
    return normalizar({});
  }
}

/**
 * Perfil con el que atiende el kiosko: el del asistente general con lo que la empresa cambió solo
 * para el kiosko (nombre, idioma, tono, trato, saludo, despedida, largo e indicaciones).
 */
export function perfilDelKiosko(base: Perfil, p: Personalizacion): Perfil {
  const h = p.habla;
  return {
    ...base,
    asistente: h.nombre || base.asistente,
    idioma: (h.idioma || base.idioma) as Idioma,
    tono: h.tono || base.tono,
    trato: h.trato || base.trato,
    saludo: h.saludo || base.saludo,
    despedida: h.despedida,
    largo: h.largo,
    indicaciones: [base.indicaciones, h.indicaciones].map((s) => s.trim().replace(/\.$/, "")).filter(Boolean).join(". "),
  };
}

// ---------- colores ----------

type RGB = [number, number, number];
const aRGB = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const aHex = (c: RGB) => `#${c.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("")}`;
const mezclar = (a: RGB, b: RGB, cuanto: number): RGB => a.map((x, i) => x + (b[i] - x) * cuanto) as RGB;

/** Luminancia relativa (WCAG), de 0 (negro) a 1 (blanco). */
export function luminancia(hex: string): number {
  const [r, g, b] = aRGB(hex).map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const FONDO_NEUTRO = "#09090b";
const TEXTO_CLARO = "#f4f4f5";
const TEXTO_OSCURO = "#18181b";

export type Tema = {
  /** true: fondo claro con texto oscuro */
  claro: boolean;
  /** variables CSS que se ponen en la página */
  variables: Record<string, string>;
  /** color del texto en "r, g, b", para resaltados con transparencia */
  rgbTexto: string;
  /** color de la barra del navegador */
  barra: string;
};

/**
 * Colores de toda la pantalla a partir de lo que eligió la empresa. Con un color de fondo propio, los
 * paneles, las líneas y el texto se calculan para que siempre haya contraste; sin él, queda el
 * diseño neutro (grafito y luz). `urlImagen` es de dónde se lee la imagen de fondo.
 */
export function temaDe(p: Personalizacion, urlImagen = "/api/fondo"): Tema {
  const conImagen = p.fondo.tipo === "imagen" && Boolean(p.fondo.imagen);
  const base = p.fondo.color || FONDO_NEUTRO;
  // sobre una imagen el velo oscuro manda: el texto va claro salvo que casi no haya velo y el color base sea claro
  const claro = conImagen ? p.fondo.velo < 25 && luminancia(base) > 0.45 : luminancia(base) > 0.45;
  const rgbBase = aRGB(base);
  const rgbTexto = aRGB(claro ? TEXTO_OSCURO : TEXTO_CLARO);
  // sin color propio se conserva tal cual el diseño neutro del kiosko
  const neutro = base === FONDO_NEUTRO && !claro;
  const hacia = (cuanto: number, delNeutro: string) => (neutro ? delNeutro : aHex(mezclar(rgbBase, rgbTexto, cuanto)));
  const acento = p.acento || (claro ? TEXTO_OSCURO : "#fafafa");
  const sobre = luminancia(acento) > 0.4 ? "#09090b" : "#fafafa";
  const orbe = aRGB(p.personaje.color || p.acento || (claro ? TEXTO_OSCURO : TEXTO_CLARO));

  let escena: string;
  if (conImagen) {
    const velo = (p.fondo.velo / 100).toFixed(2);
    const tinte = claro ? "255, 255, 255" : "0, 0, 0";
    escena = `linear-gradient(rgba(${tinte}, ${velo}), rgba(${tinte}, ${velo})), url("${urlImagen}?v=${encodeURIComponent(p.fondo.imagen)}") center / cover no-repeat ${base}`;
  } else if (p.fondo.tipo === "color") {
    escena = base;
  } else {
    const luz = p.fondo.color2 || hacia(0.07, "#17171a");
    const medio = neutro && !p.fondo.color2 ? "#0c0c0e" : aHex(mezclar(aRGB(luz), rgbBase, 0.72));
    escena = `radial-gradient(90% 60% at 50% 38%, ${luz} 0%, ${medio} 55%, ${base} 100%)`;
  }

  return {
    claro,
    rgbTexto: rgbTexto.join(", "),
    barra: base,
    variables: {
      "--color-fondo": base,
      "--color-fondo-2": hacia(0.035, "#111113"),
      "--color-panel": hacia(0.065, "#18181b"),
      "--color-panel-2": hacia(0.11, "#222226"),
      "--color-linea": hacia(0.17, "#2c2c31"),
      "--color-texto": aHex(rgbTexto),
      "--color-texto-2": hacia(0.64, "#a1a1aa"),
      "--color-texto-3": hacia(0.44, "#71717a"),
      "--color-claro": acento,
      "--color-sobre": sobre,
      "--color-orbe": orbe.join(", "),
      "--escena": escena,
    },
  };
}

/** Cuánto ocupa el personaje en su espacio. */
export const ESCALA_PERSONAJE = { pequeno: 0.78, normal: 1, grande: 1.2 } as const;
