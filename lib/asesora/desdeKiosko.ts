// Convierte los productos de la cuenta (lib/pedidos) en fichas para el catálogo de la asesora.
// ANA no tiene un campo "color": se reconocen en el nombre y la descripción para poder filtrar
// por voz ("los negros") y pintar la muestra de la ficha.
import type { ProductoKiosko } from "../pedidos";
import { normalizar } from "../texto";
import type { ProductoVista } from "./tipos";

export const COLORES: Record<string, string> = {
  negro: "#1f1f22", blanco: "#f4f2ee", gris: "#9a9aa0", rojo: "#c8363b", azul: "#2f5fb3", verde: "#3f8a4f",
  amarillo: "#e8c547", naranja: "#e07a2e", rosa: "#e59bb4", morado: "#7a4fa3", marron: "#7b5236", beige: "#d9c7a7",
  dorado: "#c9a54a", plateado: "#c0c4c8", celeste: "#8cc4e8", vino: "#6e2032", crema: "#efe6d2",
  black: "#1f1f22", white: "#f4f2ee", red: "#c8363b", blue: "#2f5fb3", green: "#3f8a4f", brown: "#7b5236",
};

function colorEn(texto: string): string | undefined {
  const t = normalizar(texto);
  return Object.keys(COLORES).find((c) => new RegExp(`\\b(${c}|${c.slice(0, -1)}[oa]s?|${c}e?s)\\b`).test(t));
}

export function aVista(p: ProductoKiosko): ProductoVista {
  const color = colorEn(`${p.nombre} ${p.descripcion}`);
  return {
    id: String(p.id),
    nombre: p.nombre,
    categoria: p.categoria,
    descripcion: p.descripcion,
    precioCents: p.precioCents,
    moneda: p.moneda,
    atributos: color ? [color] : [],
    muestra: color ? COLORES[color] : undefined,
  };
}
