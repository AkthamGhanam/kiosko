// Tipos de la asesora 3D (kiosko solo por voz). Se comparten entre servidor y navegador:
// nada de aquí importa React, Three.js ni APIs del navegador.

/** Ficha de un producto tal como se muestra en el catálogo flotante. */
export type ProductoVista = {
  id: string;
  nombre: string;
  categoria: string;
  descripcion: string;
  /** precio en centavos y moneda: el texto lo arma `formatoDinero` */
  precioCents: number;
  moneda: string;
  /** palabras por las que se puede filtrar: color, material, talla, sabor… (normalizadas) */
  atributos: string[];
  /** color de muestra para la ficha y el placeholder 3D (hex). Opcional. */
  muestra?: string;
  /** imagen o modelo .glb del producto, si la cuenta lo tiene */
  imagen?: string;
};

/** Filtros activos del catálogo. Todo opcional: vacío = todo el catálogo. */
export type Filtros = {
  busqueda?: string;
  categoria?: string;
  atributos?: string[];
  precioMinCents?: number;
  precioMaxCents?: number;
  orden?: "relevancia" | "precio_asc" | "precio_desc";
};

/**
 * Lo que se ve del catálogo. Es la única fuente de verdad de la región "vista" de la máquina:
 * el LLM no la escribe, la producen las herramientas al ejecutarse sobre el catálogo real.
 */
export type VistaCatalogo = {
  abierto: boolean;
  filtros: Filtros;
  /** ids de la página visible, en orden (1 = primera tarjeta) */
  visibles: string[];
  total: number;
  pagina: number;
  /** id del producto que la asesora está explicando (tarjeta resaltada y gesto de señalar) */
  foco: string | null;
};

export const VISTA_CERRADA: VistaCatalogo = { abierto: false, filtros: {}, visibles: [], total: 0, pagina: 0, foco: null };

/** Tarjetas por página. 4 en un tótem 9:16: legibles a 1 m y fáciles de nombrar por posición (Hick/Miller). */
export const POR_PAGINA = 4;

export type MensajeHistorial = { rol: "cliente" | "asesora"; texto: string };

/** Una llamada a herramienta, venga del LLM o del intérprete local. */
export type LlamadaUI = { nombre: NombreHerramienta; argumentos: Record<string, unknown> };

export type NombreHerramienta =
  | "mostrar_catalogo"
  | "filtrar_catalogo"
  | "enfocar_producto"
  | "cambiar_pagina"
  | "ocultar_catalogo"
  | "finalizar_conversacion";

/** Respuesta de un turno: lo que la asesora dice y cómo queda la pantalla. */
export type RespuestaTurno = {
  texto: string;
  vista: VistaCatalogo;
  /** true: el cliente se despidió; el kiosko vuelve a esperar al siguiente */
  finalizar: boolean;
  /** herramientas que se ejecutaron (para registro y pruebas) */
  herramientas: string[];
  proveedor: string;
};
