// Herramientas visuales de la asesora (function calling). El LLM no dibuja ni decide qué se ve:
// pide una herramienta, el código la valida con Zod y la ejecuta contra el catálogo real. Lo que
// vuelve al modelo es un resumen corto de lo que quedó en pantalla, para que hable de eso y de nada más.
import { z } from "zod";
import { formatoDinero } from "../dinero";
import { armarVista } from "./catalogo";
import { POR_PAGINA, VISTA_CERRADA, type Filtros, type LlamadaUI, type NombreHerramienta, type ProductoVista, type VistaCatalogo } from "./tipos";

const dinero = z.number().nonnegative().max(1e9);
const texto = z.string().trim().max(80);

const FiltrosArgs = z.object({
  busqueda: texto.optional(),
  categoria: texto.optional(),
  atributos: z.array(texto).max(6).optional(),
  precio_min: dinero.optional(),
  precio_max: dinero.optional(),
  orden: z.enum(["relevancia", "precio_asc", "precio_desc"]).optional(),
});

export const ESQUEMAS = {
  mostrar_catalogo: FiltrosArgs,
  filtrar_catalogo: FiltrosArgs.extend({ reemplazar: z.boolean().optional() }),
  enfocar_producto: z.object({ posicion: z.number().int().min(-1).max(99).optional(), producto_id: z.string().max(80).optional() }),
  cambiar_pagina: z.object({ direccion: z.enum(["siguiente", "anterior"]) }),
  ocultar_catalogo: z.object({}),
  finalizar_conversacion: z.object({}),
} satisfies Record<NombreHerramienta, z.ZodTypeAny>;

const filtrosProps = {
  busqueda: { type: "string", description: "Lo que busca el cliente en sus palabras: 'zapatillas para correr', 'algo para regalar'." },
  categoria: { type: "string", description: "Categoría del catálogo, si el cliente la nombra." },
  atributos: {
    type: "array",
    items: { type: "string" },
    description: "Rasgos que TODOS los productos deben tener: color, material, talla, sabor. Ej: ['negro'] o ['cuero','marrón'].",
  },
  precio_min: { type: "number", description: "Precio mínimo en la moneda del catálogo (unidades, no centavos)." },
  precio_max: { type: "number", description: "Precio máximo en la moneda del catálogo (unidades, no centavos)." },
  orden: { type: "string", enum: ["relevancia", "precio_asc", "precio_desc"], description: "'más baratos' = precio_asc." },
};

/** Definiciones en formato OpenAI-compatible (Groq, Gemini, OpenAI…): las mismas que usa lib/llm.ts. */
export const DEFINICIONES_UI = [
  {
    type: "function",
    function: {
      name: "mostrar_catalogo",
      description:
        "Abre el catálogo visual junto a la asesora con los productos que coinciden. Úsala cuando el cliente pida ver productos, opciones, modelos o 'qué tienes'. Reemplaza los filtros anteriores.",
      parameters: { type: "object", properties: filtrosProps },
    },
  },
  {
    type: "function",
    function: {
      name: "filtrar_catalogo",
      description:
        "Refina el catálogo YA abierto: 'solo los negros', 'más baratos de 50', 'ordénalos por precio'. Suma a los filtros actuales salvo reemplazar=true.",
      parameters: { type: "object", properties: { ...filtrosProps, reemplazar: { type: "boolean" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "enfocar_producto",
      description:
        "Resalta una tarjeta para explicarla. 'el segundo' = posicion 2; 'el último' = posicion -1. Usa producto_id si el cliente lo nombra por su nombre.",
      parameters: {
        type: "object",
        properties: { posicion: { type: "integer", description: "1 = primera tarjeta visible; -1 = la última." }, producto_id: { type: "string" } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cambiar_pagina",
      description: "Muestra las siguientes (o anteriores) tarjetas cuando hay más resultados: 'muéstrame más', 'otros', 'los anteriores'.",
      parameters: { type: "object", properties: { direccion: { type: "string", enum: ["siguiente", "anterior"] } }, required: ["direccion"] },
    },
  },
  {
    type: "function",
    function: {
      name: "ocultar_catalogo",
      description: "Cierra el catálogo y la asesora vuelve al centro: 'cierra eso', 'ya no', 'volvamos a hablar'.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "finalizar_conversacion",
      description: "El cliente se despide o dice que no necesita nada más. Reinicia el kiosko para la siguiente persona.",
      parameters: { type: "object", properties: {} },
    },
  },
] as const;

export type ResultadoHerramienta = {
  vista: VistaCatalogo;
  finalizar: boolean;
  /** lo que el modelo lee como resultado (corto: cada token cuenta en latencia) */
  paraModelo: Record<string, unknown>;
};

const aCents = (n: number | undefined) => (n == null ? undefined : Math.round(n * 100));

function filtrosDesde(a: z.infer<typeof FiltrosArgs>): Filtros {
  const f: Filtros = {};
  if (a.busqueda) f.busqueda = a.busqueda;
  if (a.categoria) f.categoria = a.categoria;
  if (a.atributos?.length) f.atributos = a.atributos;
  if (a.precio_min != null) f.precioMinCents = aCents(a.precio_min);
  if (a.precio_max != null) f.precioMaxCents = aCents(a.precio_max);
  if (a.orden) f.orden = a.orden;
  return f;
}

/** Lo que el modelo necesita saber de la pantalla para hablar de ella (posiciones incluidas). */
export function resumenVista(v: VistaCatalogo, catalogo: ProductoVista[]) {
  if (!v.abierto) return { catalogo: "cerrado" };
  const porId = new Map(catalogo.map((p) => [p.id, p]));
  return {
    catalogo: "abierto",
    total: v.total,
    pagina: v.pagina + 1,
    hay_mas: (v.pagina + 1) * POR_PAGINA < v.total,
    en_pantalla: v.visibles.map((id, i) => {
      const p = porId.get(id)!;
      return { posicion: i + 1, id, nombre: p.nombre, precio: formatoDinero(p.precioCents, p.moneda), rasgos: p.atributos.slice(0, 4).join(", ") };
    }),
    foco: v.foco ? porId.get(v.foco)?.nombre : null,
  };
}

/**
 * Ejecuta una herramienta. Nunca lanza: un argumento inválido o una posición inexistente se
 * devuelven como `error` para que el modelo se corrija o se lo diga al cliente.
 */
export function ejecutarUI(catalogo: ProductoVista[], vista: VistaCatalogo, llamada: LlamadaUI): ResultadoHerramienta {
  const esquema = ESQUEMAS[llamada.nombre];
  if (!esquema) return { vista, finalizar: false, paraModelo: { error: `herramienta desconocida: ${llamada.nombre}` } };
  const p = esquema.safeParse(llamada.argumentos ?? {});
  if (!p.success) return { vista, finalizar: false, paraModelo: { error: "argumentos inválidos", detalle: p.error.issues[0]?.message } };
  const a = p.data as Record<string, unknown>;
  const fin = (v: VistaCatalogo, extra: Record<string, unknown> = {}): ResultadoHerramienta => ({
    vista: v,
    finalizar: false,
    paraModelo: { ...resumenVista(v, catalogo), ...extra },
  });

  switch (llamada.nombre) {
    case "mostrar_catalogo": {
      const v = armarVista(catalogo, filtrosDesde(a as z.infer<typeof FiltrosArgs>));
      if (v.total === 0) {
        // nada coincide: se muestra el catálogo completo para no dejar la pantalla vacía
        const todo = armarVista(catalogo, {});
        return fin(todo, { aviso: "ningún producto coincide; se muestra el catálogo completo" });
      }
      return fin(v);
    }
    case "filtrar_catalogo": {
      const args = a as z.infer<typeof FiltrosArgs> & { reemplazar?: boolean };
      const nuevos = filtrosDesde(args);
      const base = vista.abierto && !args.reemplazar ? vista.filtros : {};
      const filtros: Filtros = {
        ...base,
        ...nuevos,
        atributos: [...new Set([...(base.atributos ?? []), ...(nuevos.atributos ?? [])])],
      };
      if (!filtros.atributos?.length) delete filtros.atributos;
      const v = armarVista(catalogo, filtros);
      if (v.total === 0) return fin(vista.abierto ? vista : armarVista(catalogo, base), { aviso: "ningún producto cumple ese filtro; la pantalla no cambió" });
      return fin(v);
    }
    case "enfocar_producto": {
      if (!vista.abierto) return fin(vista, { error: "el catálogo está cerrado" });
      const { posicion, producto_id } = a as { posicion?: number; producto_id?: string };
      let id: string | undefined;
      if (producto_id) id = vista.visibles.find((x) => x === producto_id);
      else if (posicion != null) id = posicion === -1 ? vista.visibles.at(-1) : vista.visibles[posicion - 1];
      if (!id) return fin(vista, { error: `no hay tarjeta en esa posición; hay ${vista.visibles.length} en pantalla` });
      const p = catalogo.find((x) => x.id === id)!;
      return fin(
        { ...vista, foco: id },
        { enfocado: { nombre: p.nombre, precio: formatoDinero(p.precioCents, p.moneda), descripcion: p.descripcion.slice(0, 160), rasgos: p.atributos } },
      );
    }
    case "cambiar_pagina": {
      if (!vista.abierto) return fin(vista, { error: "el catálogo está cerrado" });
      const paso = (a as { direccion: string }).direccion === "siguiente" ? 1 : -1;
      const v = armarVista(catalogo, vista.filtros, vista.pagina + paso);
      if (v.pagina === vista.pagina) return fin(vista, { aviso: paso > 0 ? "no hay más productos" : "ya está en la primera página" });
      return fin(v);
    }
    case "ocultar_catalogo":
      return fin(VISTA_CERRADA);
    case "finalizar_conversacion":
      return { vista: VISTA_CERRADA, finalizar: true, paraModelo: { ok: true } };
  }
}
