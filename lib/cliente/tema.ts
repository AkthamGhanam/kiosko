"use client";
// Pone en la página los colores y el fondo que la empresa eligió para su kiosko. Todo el diseño usa
// variables CSS (app/globals.css), así que basta con cambiarlas en <html>: no hay que tocar componentes.
import { useEffect } from "react";
import { temaDe, type Personalizacion, type Tema } from "../personalizacion";

let actual: Tema | null = null;
let puestas: string[] = [];

/** Color del texto en "r, g, b", para resaltados con transparencia que animan los componentes. */
export const rgbTexto = () => actual?.rgbTexto ?? "244, 244, 245";

export function aplicarTema(p: Personalizacion) {
  const tema = temaDe(p);
  const raiz = document.documentElement;
  for (const [k, v] of Object.entries(tema.variables)) raiz.style.setProperty(k, v);
  raiz.style.colorScheme = tema.claro ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", tema.barra);
  puestas = Object.keys(tema.variables);
  actual = tema;
}

/** Vuelve al diseño neutro (al cerrar la sesión: la siguiente cuenta no hereda nada). */
export function quitarTema() {
  const raiz = document.documentElement;
  for (const k of puestas) raiz.style.removeProperty(k);
  raiz.style.removeProperty("color-scheme");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#09090b");
  puestas = [];
  actual = null;
}

/** Mantiene la página con el tema de `p`; con null, el diseño neutro. */
export function useTema(p: Personalizacion | null) {
  const clave = p ? JSON.stringify([p.fondo, p.acento, p.personaje.color]) : "";
  useEffect(() => {
    if (p) aplicarTema(p);
    else quitarTema();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);
}
