// Unidades de venta. Cada empresa carga su inventario en ANA con la unidad que quiera
// ("kg", "unidad", "caja", "litro"...). El kiosko guarda toda cantidad como un entero en
// MILÉSIMAS de esa unidad: 250 g de un producto por kilo son 250; 2 cajas son 2000.
// Así el dinero y las existencias se calculan con enteros, sin errores de coma flotante.
import { normalizar } from "./texto";

export type Clase = "kg" | "g" | "lb" | "l" | "ml" | "pieza";
/** Unidad que dijo el cliente al pedir. "u" = por unidades. null = solo dijo un número. */
export type UnidadDicha = "g" | "kg" | "lb" | "l" | "ml" | "u" | null;

const CLASES: [Clase, RegExp][] = [
  ["kg", /^(kg|kgs|kilo|kilos|kilogramo|kilogramos|k)$/],
  ["g", /^(g|gr|grs|gramo|gramos)$/],
  ["lb", /^(lb|lbs|libra|libras)$/],
  ["l", /^(l|lt|lts|litro|litros)$/],
  ["ml", /^(ml|mililitro|mililitros|cc)$/],
];

export function claseDe(unidad: string): Clase {
  const u = normalizar(unidad).replace(/[.,]/g, "").trim();
  return CLASES.find(([, rx]) => rx.test(u))?.[0] ?? "pieza";
}

const MIN_FRACCION = Number(process.env.NEXT_PUBLIC_MIN_GRAMOS ?? 100) || 100;

type Regla = { min: number; paso: number; max: number; rapidos: number[] };

/** Lo mínimo que se vende, de cuánto en cuánto sube en pantalla y el tope por línea (en milésimas). */
const REGLAS: Record<Clase, Regla> = {
  kg: { min: MIN_FRACCION, paso: 50, max: 50_000, rapidos: [100, 250, 500, 750, 1000] },
  l: { min: MIN_FRACCION, paso: 50, max: 50_000, rapidos: [250, 500, 1000, 1500, 2000] },
  g: { min: MIN_FRACCION * 1000, paso: 50_000, max: 50_000_000, rapidos: [100_000, 250_000, 500_000, 1_000_000] },
  ml: { min: MIN_FRACCION * 1000, paso: 50_000, max: 50_000_000, rapidos: [250_000, 500_000, 1_000_000] },
  lb: { min: 250, paso: 250, max: 100_000, rapidos: [250, 500, 1000, 2000] },
  pieza: { min: 1000, paso: 1000, max: 500_000, rapidos: [1000, 2000, 3000, 6000, 12_000] },
};

export const reglaDe = (unidad: string): Regla => REGLAS[claseDe(unidad)];

/** Tope absoluto de una línea, para validar lo que llega del navegador. */
export const MAX_CANTIDAD = 50_000_000;

/** Ajusta una cantidad a lo que se puede vender: entera en unidades sueltas y dentro del mínimo y el tope. */
export function ajustarCantidad(mil: number, unidad: string): { mil: number; subioAlMinimo: boolean } {
  const r = reglaDe(unidad);
  let c = Math.round(mil);
  if (claseDe(unidad) === "pieza") c = Math.ceil(c / 1000 - 1e-9) * 1000;
  const subio = c < r.min;
  return { mil: Math.min(r.max, Math.max(r.min, c)), subioAlMinimo: subio };
}

export function cantidadValida(mil: number, unidad: string): boolean {
  const r = reglaDe(unidad);
  if (!Number.isInteger(mil) || mil < r.min || mil > r.max) return false;
  return claseDe(unidad) !== "pieza" || mil % 1000 === 0;
}

const numero = (n: number, decimales = 3) => n.toLocaleString("es", { maximumFractionDigits: decimales, useGrouping: false });

/** Plural sencillo de la unidad que escribió la empresa: "caja" -> "cajas", "unidad" -> "unidades". */
function plural(unidad: string, n: number): string {
  const u = unidad.trim();
  if (n === 1 || !u || /s$/i.test(u) || u.length <= 3 || /\.$/.test(u)) return u;
  return /[aeiouáéíóú]$/i.test(u) ? `${u}s` : `${u}es`;
}

const ES_UNIDAD = /^(|u|ud|uds|und|unds|un|unid|unidad|unidades|pieza|piezas|pza|pzas|c\/u)$/;

/** Nombre corto de la unidad para precios: "kg", "ud.", "caja". */
export function unidadCorta(unidad: string): string {
  const c = claseDe(unidad);
  if (c !== "pieza") return c;
  return ES_UNIDAD.test(normalizar(unidad).replace(/\./g, "")) ? "ud." : unidad.trim().toLowerCase();
}

/** "250 g", "1,5 kg", "2 uds.", "3 cajas". */
export function formatoCantidad(mil: number, unidad: string): string {
  const c = claseDe(unidad);
  if (c === "kg") return mil >= 1000 ? `${numero(mil / 1000)} kg` : `${numero(mil)} g`;
  if (c === "l") return mil >= 1000 ? `${numero(mil / 1000)} l` : `${numero(mil)} ml`;
  if (c === "g" || c === "ml") return mil >= 1_000_000 ? `${numero(mil / 1_000_000)} ${c === "g" ? "kg" : "l"}` : `${numero(mil / 1000)} ${c}`;
  if (c === "lb") return `${numero(mil / 1000, 2)} lb`;
  const n = mil / 1000;
  if (ES_UNIDAD.test(normalizar(unidad).replace(/\./g, ""))) return n === 1 ? "1 ud." : `${numero(n)} uds.`;
  return `${numero(n)} ${plural(unidad.toLowerCase(), n)}`;
}

/** Para preguntar la cantidad con las palabras de ese producto: "¿Cuántos gramos?", "¿Cuántas unidades?". */
export function preguntaCantidad(unidad: string): string {
  const c = claseDe(unidad);
  if (c === "kg" || c === "g") return "¿Cuántos gramos?";
  if (c === "l" || c === "ml") return "¿Cuántos mililitros?";
  if (c === "lb") return "¿Cuántas libras?";
  return "¿Cuántas unidades?";
}

export type Conversion = { ok: true; mil: number } | { ok: false; motivo: "falta_cantidad" | "otra_unidad" };

/**
 * Pasa lo que dijo el cliente ("200 gramos", "2", "medio kilo") a milésimas de la unidad del producto.
 * `articulo` es true cuando la cantidad salió de "un/una" ("dame un café"): vale 1 en lo que se vende
 * por unidades, pero en lo que se vende al peso no dice cuánto.
 */
export function convertir(unidadProducto: string, valor: number, dicha: UnidadDicha, articulo = false): Conversion {
  const c = claseDe(unidadProducto);
  const ok = (mil: number): Conversion => ({ ok: true, mil: Math.round(mil) });
  if (!(valor > 0)) return { ok: false, motivo: "falta_cantidad" };
  const peso = dicha === "g" || dicha === "kg" || dicha === "lb";
  const volumen = dicha === "l" || dicha === "ml";
  switch (c) {
    case "kg":
      if (dicha === "g") return ok(valor);
      if (dicha === "kg") return ok(valor * 1000);
      if (dicha === "lb") return ok(valor * 453.592);
      if (volumen || dicha === "u") return { ok: false, motivo: "otra_unidad" };
      if (articulo) return { ok: false, motivo: "falta_cantidad" };
      // un número solo: hasta 10 son kilos ("2 de arroz"), de ahí en adelante gramos ("100 de maní")
      return ok(valor <= 10 ? valor * 1000 : valor);
    case "g":
      if (dicha === "kg") return ok(valor * 1_000_000);
      if (dicha === "lb") return ok(valor * 453_592);
      if (volumen || dicha === "u") return { ok: false, motivo: "otra_unidad" };
      if (articulo) return { ok: false, motivo: "falta_cantidad" };
      return ok(valor * 1000);
    case "lb":
      if (dicha === "g") return ok((valor / 453.592) * 1000);
      if (dicha === "kg") return ok((valor / 0.453592) * 1000);
      if (volumen || dicha === "u") return { ok: false, motivo: "otra_unidad" };
      if (articulo) return { ok: false, motivo: "falta_cantidad" };
      return ok(valor * 1000);
    case "l":
      if (dicha === "ml") return ok(valor);
      if (dicha === "l") return ok(valor * 1000);
      if (peso || dicha === "u") return { ok: false, motivo: "otra_unidad" };
      if (articulo) return { ok: false, motivo: "falta_cantidad" };
      return ok(valor <= 10 ? valor * 1000 : valor);
    case "ml":
      if (dicha === "l") return ok(valor * 1_000_000);
      if (peso || dicha === "u") return { ok: false, motivo: "otra_unidad" };
      if (articulo) return { ok: false, motivo: "falta_cantidad" };
      return ok(valor * 1000);
    default:
      if (peso || volumen) return { ok: false, motivo: "otra_unidad" };
      return ok(valor * 1000);
  }
}

/** Lo inverso de `convertir`: una cantidad en milésimas dicha con número y unidad, sin ambigüedad. */
export function desdeMilesimas(mil: number, unidad: string): { cantidad: number; unidad: Exclude<UnidadDicha, null> } {
  const c = claseDe(unidad);
  if (c === "kg") return { cantidad: mil, unidad: "g" };
  if (c === "l") return { cantidad: mil, unidad: "ml" };
  if (c === "pieza") return { cantidad: mil / 1000, unidad: "u" };
  return { cantidad: mil / 1000, unidad: c };
}
