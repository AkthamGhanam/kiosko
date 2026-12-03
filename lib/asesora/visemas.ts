// Sincronización labial. Usa el juego de 15 visemas de Oculus/ARKit, que es el que traen la
// mayoría de avatares .glb (morph targets "viseme_aa", "viseme_O"…).
//
// Fuentes de tiempo, de mejor a peor:
//  1. Visemas del motor TTS (Azure Speech los emite con su tiempo).
//  2. Tiempos por carácter (ElevenLabs "stream with timestamps" → `alignment`): se convierten aquí.
//  3. Estimación por longitud de texto (voz del navegador, sin tiempos): se corrige con onboundary.
//  4. Volumen del audio (AnalyserNode): solo abre y cierra la mandíbula. Se mezcla con lo anterior.
export const VISEMAS = ["sil", "PP", "FF", "TH", "DD", "kk", "CH", "SS", "nn", "RR", "aa", "E", "I", "O", "U"] as const;
export type Visema = (typeof VISEMAS)[number];

export type MarcaVisema = { t: number; v: Visema };

/** Letra (español normalizado) → visema. Aproximación grafema-fonema suficiente para un avatar. */
const LETRA: Record<string, Visema> = {
  a: "aa", e: "E", i: "I", y: "I", o: "O", u: "U",
  p: "PP", b: "PP", m: "PP", v: "PP",
  f: "FF",
  t: "DD", d: "DD", l: "DD",
  c: "kk", k: "kk", g: "kk", j: "kk", q: "kk", x: "kk",
  s: "SS", z: "SS",
  n: "nn", "ñ": "nn",
  r: "RR",
  h: "sil",
};

/** Normaliza carácter por carácter (mismo largo que el original, para no desalinear tiempos). */
const porLetra = (s: string) => [...s].map((c) => (c === "ñ" || c === "Ñ" ? "ñ" : c.toLowerCase().normalize("NFD")[0] ?? " ")).join("");

function visemaDeLetra(texto: string, i: number): Visema {
  const c = texto[i];
  const sig = texto[i + 1] ?? "";
  if (c === "c" && sig === "h") return "CH";
  if (c === "l" && sig === "l") return "CH"; // "ll" ≈ "y" africada
  if (c === "c" && /[ei]/.test(sig)) return "SS"; // seseo latinoamericano
  return LETRA[c] ?? "sil";
}

/** Línea de tiempo desde los tiempos por carácter de ElevenLabs (`alignment`). */
export function desdeAlineacion(al: { characters: string[]; character_start_times_seconds: number[] }, desfase = 0): MarcaVisema[] {
  const texto = porLetra(al.characters.map((c) => c[0] ?? " ").join(""));
  const marcas: MarcaVisema[] = [];
  for (let i = 0; i < al.characters.length; i++) {
    const v = /\s/.test(al.characters[i]) ? "sil" : visemaDeLetra(texto, i);
    if (marcas.at(-1)?.v !== v) marcas.push({ t: desfase + al.character_start_times_seconds[i], v });
  }
  marcas.push({ t: desfase + (al.character_start_times_seconds.at(-1) ?? 0) + 0.12, v: "sil" });
  return marcas;
}

/** Estimación sin tiempos reales: ~13 caracteres por segundo a velocidad 1, pausas en signos. */
export function estimar(texto: string, velocidad = 1): MarcaVisema[] {
  const n = porLetra(texto);
  const dur = 0.075 / velocidad;
  const marcas: MarcaVisema[] = [];
  let t = 0;
  const chars = [...texto];
  for (let i = 0; i < chars.length; i++) {
    const original = chars[i];
    if (/[.,;:?!]/.test(original)) {
      marcas.push({ t, v: "sil" });
      t += 0.22 / velocidad;
      continue;
    }
    const c = n[i] ?? " ";
    const v: Visema = /\s/.test(c) ? "sil" : visemaDeLetra(n, i);
    if (marcas.at(-1)?.v !== v) marcas.push({ t, v });
    t += /\s/.test(c) ? dur * 0.6 : dur;
  }
  marcas.push({ t, v: "sil" });
  return marcas;
}

/** Visema activo en el segundo `t` (búsqueda binaria: se llama 60 veces por segundo). */
export function visemaEn(marcas: MarcaVisema[], t: number): Visema {
  let lo = 0;
  let hi = marcas.length - 1;
  if (hi < 0 || t < marcas[0].t) return "sil";
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (marcas[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return marcas[lo].v;
}

/** Cuánto abre la mandíbula cada visema (para el placeholder sin morph targets). */
export const APERTURA: Record<Visema, number> = {
  sil: 0, PP: 0.02, FF: 0.12, TH: 0.18, DD: 0.3, kk: 0.35, CH: 0.3, SS: 0.2, nn: 0.25, RR: 0.35, aa: 1, E: 0.65, I: 0.45, O: 0.8, U: 0.5,
};
/** Cuánto redondea los labios (0 = estirados, 1 = en "u"). */
export const REDONDEZ: Record<Visema, number> = {
  sil: 0.3, PP: 0.4, FF: 0.3, TH: 0.3, DD: 0.3, kk: 0.4, CH: 0.7, SS: 0.1, nn: 0.3, RR: 0.4, aa: 0.3, E: 0.1, I: 0, O: 0.85, U: 1,
};

/**
 * Estado de la boca, mutable a propósito: lo escribe el reproductor de voz y lo lee el render en
 * cada cuadro. Pasarlo por React (setState 60 veces por segundo) re-renderizaría la escena entera.
 */
export const boca = {
  marcas: [] as MarcaVisema[],
  /** performance.now()/1000 cuando empezó el audio; null = no está hablando */
  inicio: null as number | null,
  /** volumen 0..1 del audio, si hay AnalyserNode */
  volumen: 0,
  visemaActual(ahora: number): Visema {
    return this.inicio == null ? "sil" : visemaEn(this.marcas, ahora - this.inicio);
  },
};
