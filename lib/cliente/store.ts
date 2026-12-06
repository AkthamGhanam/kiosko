"use client";
// Estado global mínimo del kiosko (sin dependencias): useSyncExternalStore.
import { useSyncExternalStore } from "react";
import { PERFIL_NEUTRO } from "../ana/perfil";
import { PERSONALIZACION_NEUTRA } from "../personalizacion";
import type { EstadoAsistente, FacturaCliente, Fase, ItemCarrito, Mensaje, Pantalla, Perfil, Personalizacion, ProductoCliente } from "./tipos";

export type EstadoKiosko = {
  pantalla: Pantalla;
  /** cuenta con la sesión abierta en este kiosko */
  correo: string;
  /** cómo es y cómo habla el asistente de esa cuenta, y qué sabe de su empresa */
  perfil: Perfil;
  /** fondo, personaje, voz y textos que la empresa eligió para su kiosko */
  personalizacion: Personalizacion;
  productos: ProductoCliente[];
  /** false: no se pudo hablar con ANA y se usa la última copia de los datos */
  conectado: boolean;
  sinInventario: boolean;
  /** el cliente ya tocó la pantalla (los navegadores exigen un toque para sonar y escuchar) */
  iniciado: boolean;
  fase: Fase;
  estado: EstadoAsistente;
  mensajes: Mensaje[];
  carrito: ItemCarrito[];
  esperandoConfirmacion: boolean;
  factura: FacturaCliente | null;
  /** id del último producto agregado (para animarlo) */
  ultimoAgregado: number | null;
  textoParcial: string; // lo que el micrófono va entendiendo
  carritoAbierto: boolean;
  vozDisponible: boolean;
  microfonoDisponible: boolean;
  proveedor: string;
  menuAbierto: boolean;
  categoriaMenu: string | null;
  sugerencia: ItemCarrito[];
  gestionAbierta: boolean;
};

/** Lo que pertenece a la conversación en curso: se borra en cada pedido nuevo y al cambiar de cuenta. */
const conversacion = {
  fase: "pedido" as Fase,
  estado: "reposo" as EstadoAsistente,
  mensajes: [] as Mensaje[],
  carrito: [] as ItemCarrito[],
  esperandoConfirmacion: false,
  factura: null as FacturaCliente | null,
  ultimoAgregado: null as number | null,
  textoParcial: "",
  carritoAbierto: false,
  menuAbierto: false,
  categoriaMenu: null as string | null,
  sugerencia: [] as ItemCarrito[],
};

const inicial: EstadoKiosko = {
  pantalla: "cargando",
  correo: "",
  perfil: PERFIL_NEUTRO,
  personalizacion: PERSONALIZACION_NEUTRA,
  productos: [],
  conectado: true,
  sinInventario: false,
  iniciado: false,
  vozDisponible: true,
  microfonoDisponible: false,
  proveedor: "",
  gestionAbierta: false,
  ...conversacion,
};

let estado = inicial;
const oyentes = new Set<() => void>();

export function obtener() {
  return estado;
}

export function fijar(parcial: Partial<EstadoKiosko> | ((e: EstadoKiosko) => Partial<EstadoKiosko>)) {
  const cambio = typeof parcial === "function" ? parcial(estado) : parcial;
  estado = { ...estado, ...cambio };
  oyentes.forEach((o) => o());
}

/** Deja la conversación como al principio (pedido nuevo). */
export const conversacionVacia = () => ({ ...conversacion, mensajes: [], carrito: [], sugerencia: [] });

/** Olvida todo lo de la cuenta anterior: otra cuenta empieza de cero en este kiosko. */
export function olvidarCuenta(pantalla: Pantalla) {
  fijar({ ...inicial, ...conversacionVacia(), pantalla });
}

function suscribir(o: () => void) {
  oyentes.add(o);
  return () => oyentes.delete(o);
}

export function useKiosko<T>(selector: (e: EstadoKiosko) => T): T {
  return useSyncExternalStore(suscribir, () => selector(estado), () => selector(inicial));
}

let idMensaje = 1;
export function agregarMensaje(rol: Mensaje["rol"], texto: string) {
  fijar((e) => ({ mensajes: [...e.mensajes, { id: idMensaje++, rol, texto }].slice(-12) }));
}
