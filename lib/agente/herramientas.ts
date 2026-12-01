// Herramientas que el asistente puede usar. El LLM solo decide QUÉ herramienta llamar;
// los precios, totales y existencias los calcula siempre este código con el catálogo de la cuenta.
import { z } from "zod";
import { buscarProducto, puntuar } from "../buscar";
import { cotizarCon, confirmarPedido, alcanza, type Factura, type LineaRechazada, type ProductoKiosko } from "../pedidos";
import { formatoDinero, formatoTotales } from "../dinero";
import { ajustarCantidad, convertir, formatoCantidad, preguntaCantidad, reglaDe, unidadCorta, type UnidadDicha } from "../unidades";
import type { Canal, ItemCarrito } from "../esquemas";
import type { Perfil } from "../ana/perfil";

export type Contexto = {
  /** Cuenta de la sesión: todo lo que se lee o se escribe es de esta cuenta. */
  cuenta: string;
  perfil: Perfil;
  productos: ProductoKiosko[];
  carrito: ItemCarrito[];
  esperandoConfirmacion: boolean;
  /** true solo si el asistente ya había pedido confirmación ANTES de este mensaje del cliente */
  confirmacionPermitida: boolean;
  canal: Canal;
  /** recomendación pendiente de que el cliente la acepte */
  sugerencia: ItemCarrito[];
  /** el kiosko debe abrir el menú táctil (no entendió o el producto es ambiguo) */
  abrirMenu: boolean;
  categoriaMenu?: string;
  factura?: Factura;
  rechazadas?: LineaRechazada[];
};

export const precioDe = (p: ProductoKiosko) => `${formatoDinero(p.precioCents, p.moneda)} / ${unidadCorta(p.unidad)}`;
const agotado = (p: ProductoKiosko) => !alcanza(p, reglaDe(p.unidad).min);
const disponibleDe = (p: ProductoKiosko) => (p.stockMil === null ? "sí" : agotado(p) ? "agotado" : formatoCantidad(p.stockMil, p.unidad));

const ficha = (p: ProductoKiosko) => ({
  nombre: p.nombre,
  categoria: p.categoria || undefined,
  precio: precioDe(p),
  disponible: disponibleDe(p),
  ...(p.descripcion ? { descripcion: p.descripcion.slice(0, 200) } : {}),
});

const Unidad = z.preprocess(
  (v) => (typeof v === "string" ? ({ gramos: "g", gramo: "g", gr: "g", kilo: "kg", kilos: "kg", libra: "lb", libras: "lb", litro: "l", litros: "l", unidad: "u", unidades: "u" } as Record<string, string>)[v.toLowerCase()] ?? v.toLowerCase() : v),
  z.enum(["g", "kg", "lb", "l", "ml", "u"]).nullish(),
);
const Cantidad = z.coerce.number().positive().max(100_000);

export const ArgsBuscar = z.object({ consulta: z.string().min(1).max(100) });
export const ArgsAgregar = z.object({
  items: z
    .array(
      z.object({
        producto: z.string().min(1).max(100),
        cantidad: Cantidad.optional(),
        unidad: Unidad,
        /** solo las pone el intérprete local */
        articulo: z.boolean().optional(),
        minimo: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(30),
});
export const ArgsQuitar = z.object({ producto: z.string().min(1).max(100) });
export const ArgsCambiar = z.object({ producto: z.string().min(1).max(100), cantidad: Cantidad, unidad: Unidad });
export const ArgsSugerir = z.object({
  motivo: z.string().max(200).optional(),
  items: z.array(z.object({ producto: z.string().min(1).max(100), cantidad: Cantidad.optional(), unidad: Unidad })).min(1).max(12),
});
export const ArgsMenu = z.object({ categoria: z.string().max(60).optional() });

export function buscar_productos(ctx: Contexto, args: z.infer<typeof ArgsBuscar>) {
  const q = args.consulta.toLowerCase();
  const porNombre = puntuar(args.consulta, ctx.productos).filter((x) => x.puntaje >= 0.5).map((x) => x.producto);
  // también por categoría o descripción: "algo dulce", "bebidas"
  const porTexto = ctx.productos.filter((p) => !porNombre.includes(p) && q.length > 2 && `${p.categoria} ${p.descripcion}`.toLowerCase().includes(q));
  const r = [...porNombre, ...porTexto].slice(0, 6).map(ficha);
  return r.length ? { resultados: r } : { resultados: [], nota: "No hay productos parecidos en el catálogo." };
}

/** Alternativas con existencias en la misma categoría. */
function alternativas(ctx: Contexto, p: ProductoKiosko, mil: number) {
  return ctx.productos
    .filter((x) => x.id !== p.id && x.categoria === p.categoria && x.unidad === p.unidad && alcanza(x, mil))
    .slice(0, 3)
    .map((x) => x.nombre);
}

/**
 * Al hablar la gente se corrige: "100 de cumo... comino". Si la frase completa no da un
 * producto claro, se prueba con las últimas palabras ("comino").
 */
export function buscarConCorreccion(texto: string, productos: ProductoKiosko[]) {
  const r = buscarProducto(texto, productos);
  if (r.tipo === "exacto") return r;
  const palabras = texto.trim().split(/\s+/);
  for (let i = 1; i < palabras.length; i++) {
    const otra = buscarProducto(palabras.slice(i).join(" "), productos);
    if (otra.tipo === "exacto") return otra;
  }
  return r;
}

type Pedida = { cantidad?: number; unidad?: UnidadDicha | "u"; articulo?: boolean; minimo?: boolean };

/** Lo que pidió el cliente pasado a milésimas de la unidad del producto, ya dentro de lo que se puede vender. */
function cantidadPara(p: ProductoKiosko, it: Pedida) {
  if (it.minimo) return { ok: true as const, mil: reglaDe(p.unidad).min, subio: false };
  if (it.cantidad === undefined) return { ok: false as const, motivo: "falta_cantidad" as const };
  const c = convertir(p.unidad, it.cantidad, it.unidad ?? null, it.articulo);
  if (!c.ok) return c;
  const a = ajustarCantidad(c.mil, p.unidad);
  return { ok: true as const, mil: a.mil, subio: a.subioAlMinimo };
}

export function agregar_al_carrito(ctx: Contexto, args: z.infer<typeof ArgsAgregar>) {
  const agregados: { producto: string; cantidad: string }[] = [];
  const problemas: Record<string, unknown>[] = [];
  const ajustados: { producto: string; minimo: string }[] = [];
  for (const it of args.items) {
    const r = buscarConCorreccion(it.producto, ctx.productos);
    if (r.tipo === "ninguno") {
      problemas.push({ pedido: it.producto, problema: "no_existe", sugerencias: r.sugerencias.map((p) => p.nombre) });
      ctx.abrirMenu = true;
      continue;
    }
    if (r.tipo === "ambiguo") {
      problemas.push({ pedido: it.producto, problema: "ambiguo", opciones: r.opciones.map((p) => p.nombre) });
      ctx.abrirMenu = true;
      ctx.categoriaMenu = r.opciones[0]?.categoria || undefined;
      continue;
    }
    const p = r.producto;
    const c = cantidadPara(p, it);
    if (!c.ok) {
      problemas.push(
        c.motivo === "falta_cantidad"
          ? { pedido: p.nombre, problema: "falta_cantidad", pregunta: preguntaCantidad(p.unidad), precio: precioDe(p) }
          : { pedido: p.nombre, problema: "otra_unidad", se_vende_por: unidadCorta(p.unidad), precio: precioDe(p) },
      );
      continue;
    }
    const yaPedido = ctx.carrito.find((i) => i.productoId === p.id)?.cantidad ?? 0;
    if (!alcanza(p, yaPedido + c.mil)) {
      const libre = Math.max(0, (p.stockMil ?? 0) - yaPedido);
      problemas.push({ pedido: p.nombre, problema: "sin_stock", disponibles: formatoCantidad(libre, p.unidad), agotado: libre < reglaDe(p.unidad).min, alternativas: alternativas(ctx, p, c.mil) });
      continue;
    }
    ctx.carrito = yaPedido
      ? ctx.carrito.map((i) => (i.productoId === p.id ? { ...i, cantidad: i.cantidad + c.mil } : i))
      : [...ctx.carrito, { productoId: p.id, cantidad: c.mil }];
    agregados.push({ producto: p.nombre, cantidad: formatoCantidad(c.mil, p.unidad) });
    if (c.subio) ajustados.push({ producto: p.nombre, minimo: formatoCantidad(c.mil, p.unidad) });
  }
  if (ctx.carrito.length) ctx.esperandoConfirmacion = true;
  return {
    agregados,
    problemas,
    ...(ajustados.length ? { ajustados, nota: `Se subió al mínimo que se vende: ${ajustados.map((a) => `${a.producto} (${a.minimo})`).join(", ")}. Díselo al cliente.` } : {}),
    carrito: ver_carrito(ctx),
  };
}

export function quitar_del_carrito(ctx: Contexto, args: z.infer<typeof ArgsQuitar>) {
  const enCarrito = ctx.productos.filter((p) => ctx.carrito.some((i) => i.productoId === p.id));
  const r = buscarProducto(args.producto, enCarrito);
  if (r.tipo !== "exacto") return { quitado: null, nota: "Ese producto no está en el carrito.", carrito: ver_carrito(ctx) };
  ctx.carrito = ctx.carrito.filter((i) => i.productoId !== r.producto.id);
  ctx.esperandoConfirmacion = ctx.carrito.length > 0;
  return { quitado: r.producto.nombre, carrito: ver_carrito(ctx) };
}

export function cambiar_cantidad(ctx: Contexto, args: z.infer<typeof ArgsCambiar>) {
  const enCarrito = ctx.productos.filter((p) => ctx.carrito.some((i) => i.productoId === p.id));
  const r = buscarProducto(args.producto, enCarrito);
  if (r.tipo !== "exacto") return { cambiado: null, nota: "Ese producto no está en el carrito." };
  const p = r.producto;
  const c = convertir(p.unidad, args.cantidad, args.unidad ?? null);
  if (!c.ok) return { cambiado: null, problema: "otra_unidad", se_vende_por: unidadCorta(p.unidad) };
  const minimo = reglaDe(p.unidad).min;
  if (c.mil < minimo) return { cambiado: null, problema: "minimo", minimo: formatoCantidad(minimo, p.unidad), nota: "Ofrece dejarlo en el mínimo o quitarlo." };
  const mil = ajustarCantidad(c.mil, p.unidad).mil;
  if (!alcanza(p, mil)) return { cambiado: null, problema: "sin_stock", disponibles: formatoCantidad(p.stockMil ?? 0, p.unidad) };
  ctx.carrito = ctx.carrito.map((i) => (i.productoId === p.id ? { ...i, cantidad: mil } : i));
  ctx.esperandoConfirmacion = true;
  return { cambiado: p.nombre, cantidad: formatoCantidad(mil, p.unidad), carrito: ver_carrito(ctx) };
}

/**
 * Vendedor: deja una recomendación en pantalla (tarjeta "Agregar todo") a la espera de que el
 * cliente la acepte. Solo entran productos del catálogo de la cuenta que tengan existencias.
 */
export function sugerir_productos(ctx: Contexto, args: z.infer<typeof ArgsSugerir>) {
  const items: { producto: string; cantidad: string; precio: string }[] = [];
  const sugerencia: ItemCarrito[] = [];
  const fuera: string[] = [];
  for (const it of args.items) {
    const r = buscarConCorreccion(it.producto, ctx.productos);
    if (r.tipo !== "exacto" || sugerencia.some((s) => s.productoId === r.producto.id)) {
      if (r.tipo !== "exacto") fuera.push(it.producto);
      continue;
    }
    const p = r.producto;
    const c = it.cantidad === undefined ? null : cantidadPara(p, it);
    const mil = c?.ok ? c.mil : reglaDe(p.unidad).min;
    const ya = ctx.carrito.find((i) => i.productoId === p.id)?.cantidad ?? 0;
    if (!alcanza(p, ya + mil)) {
      fuera.push(p.nombre);
      continue;
    }
    items.push({ producto: p.nombre, cantidad: formatoCantidad(mil, p.unidad), precio: precioDe(p) });
    sugerencia.push({ productoId: p.id, cantidad: mil });
  }
  ctx.sugerencia = sugerencia;
  if (!sugerencia.length) return { sugerencia: [], nota: "Ninguno de esos productos está disponible en el catálogo. Busca otros con buscar_productos." };
  return {
    sugerencia: items,
    ...(fuera.length ? { no_disponibles: fuera } : {}),
    siguiente_paso: "Dile en una frase qué le recomiendas y pregunta si se los agregas. Si acepta, llama a agregar_sugerencia.",
  };
}

/** Agrega al carrito la recomendación pendiente. */
export function agregar_sugerencia(ctx: Contexto) {
  if (!ctx.sugerencia.length) return { agregados: [], nota: "No hay ninguna recomendación pendiente." };
  const nombres: string[] = [];
  for (const s of ctx.sugerencia) {
    const p = ctx.productos.find((x) => x.id === s.productoId);
    if (!p) continue;
    const ya = ctx.carrito.find((i) => i.productoId === p.id)?.cantidad ?? 0;
    if (!alcanza(p, ya + s.cantidad)) continue;
    ctx.carrito = ya ? ctx.carrito.map((i) => (i.productoId === p.id ? { ...i, cantidad: i.cantidad + s.cantidad } : i)) : [...ctx.carrito, { ...s }];
    nombres.push(p.nombre);
  }
  ctx.sugerencia = [];
  if (ctx.carrito.length) ctx.esperandoConfirmacion = true;
  return { agregados: nombres, carrito: ver_carrito(ctx) };
}

export function abrir_menu(ctx: Contexto, args: z.infer<typeof ArgsMenu>) {
  ctx.abrirMenu = true;
  const cats = [...new Set(ctx.productos.map((p) => p.categoria).filter(Boolean))];
  const cat = args.categoria ? cats.find((c) => c.toLowerCase().includes(args.categoria!.toLowerCase().slice(0, 4))) : undefined;
  ctx.categoriaMenu = cat;
  return { menu_abierto: true, categoria: cat ?? "todas" };
}

export function vaciar_carrito(ctx: Contexto) {
  ctx.carrito = [];
  ctx.esperandoConfirmacion = false;
  return { carrito: ver_carrito(ctx) };
}

export function ver_carrito(ctx: Contexto) {
  const c = cotizarCon(ctx.carrito, ctx.productos);
  return {
    lineas: c.lineas.map((l) => ({ producto: l.nombre, cantidad: formatoCantidad(l.cantidad, l.unidad), subtotal: formatoDinero(l.subtotalCents, l.moneda) })),
    total: formatoTotales(c.totales),
    vacio: c.lineas.length === 0,
  };
}

export async function confirmar_pedido(ctx: Contexto) {
  if (!ctx.carrito.length) return { ok: false, motivo: "El carrito está vacío." };
  if (!ctx.confirmacionPermitida) return { ok: false, motivo: "Primero muestra el pedido al cliente y pídele que lo confirme." };
  const r = await confirmarPedido(ctx.cuenta, ctx.carrito, ctx.canal);
  ctx.rechazadas = r.rechazadas;
  if (!r.ok) return { ok: false, motivo: "No hay existencias suficientes para ninguna línea.", rechazadas: r.rechazadas };
  ctx.factura = r.factura;
  ctx.carrito = [];
  ctx.esperandoConfirmacion = false;
  return { ok: true, orden: r.factura.numero, total: formatoTotales(r.factura.totales), rechazadas: r.rechazadas.map((x) => x.nombre) };
}

const itemCantidad = {
  type: "object",
  properties: {
    producto: { type: "string", description: "nombre tal como lo dijo el cliente" },
    cantidad: { type: "number", description: "el número que dijo el cliente" },
    unidad: { type: "string", enum: ["g", "kg", "lb", "l", "ml", "u"], description: "unidad que dijo el cliente; omítela si solo dijo un número" },
  },
  required: ["producto"],
};

/** Definiciones en formato OpenAI (Groq y Gemini aceptan el mismo formato). */
export const DEFINICIONES = [
  {
    type: "function" as const,
    function: {
      name: "buscar_productos",
      description: "Busca en el catálogo por nombre, categoría o descripción. Devuelve precio y disponibilidad. Úsala si el cliente pregunta qué hay, cuánto cuesta algo o pide una recomendación.",
      parameters: { type: "object", properties: { consulta: { type: "string" } }, required: ["consulta"] },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "agregar_al_carrito",
      description:
        "Agrega uno o varios productos. Pasa el nombre y la cantidad tal como los dijo el cliente ('medio kilo' = 0.5 kg, 'un cuarto' = 0.25 kg, 'dos' = 2 sin unidad). La herramienta convierte a la unidad en que se vende cada producto y avisa si falta la cantidad o si se vende de otra forma.",
      parameters: { type: "object", properties: { items: { type: "array", items: itemCantidad } }, required: ["items"] },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "quitar_del_carrito",
      description: "Quita un producto del carrito.",
      parameters: { type: "object", properties: { producto: { type: "string" } }, required: ["producto"] },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "cambiar_cantidad",
      description: "Cambia la cantidad de un producto que ya está en el carrito (la cantidad nueva reemplaza la anterior).",
      parameters: { type: "object", properties: itemCantidad.properties, required: ["producto", "cantidad"] },
    },
  },
  {
    type: "function" as const,
    function: { name: "ver_carrito", description: "Muestra el carrito con subtotales y total.", parameters: { type: "object", properties: {} } },
  },
  {
    type: "function" as const,
    function: { name: "vaciar_carrito", description: "Vacía el carrito si el cliente quiere empezar de nuevo o cancelar.", parameters: { type: "object", properties: {} } },
  },
  {
    type: "function" as const,
    function: {
      name: "sugerir_productos",
      description:
        "Recomendación de vendedor: cuando el cliente cuenta qué necesita, qué va a preparar o pide un consejo, elige del catálogo los productos que le sirven (con una cantidad razonable) y llama a esta herramienta. Quedan en pantalla esperando que el cliente los acepte.",
      parameters: {
        type: "object",
        properties: { motivo: { type: "string", description: "para qué los recomiendas" }, items: { type: "array", items: itemCantidad } },
        required: ["items"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "agregar_sugerencia",
      description: "Agrega al carrito los productos que recomendaste con sugerir_productos, cuando el cliente acepta ('sí', 'dale', 'agrégalos').",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "abrir_menu",
      description: "Abre el menú táctil en pantalla para que el cliente toque los productos. Úsala cuando no entiendas lo que pide o quiera ver opciones.",
      parameters: { type: "object", properties: { categoria: { type: "string", description: "opcional: una categoría del catálogo" } } },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "confirmar_pedido",
      description: "Cierra y registra el pedido. SOLO después de que el cliente confirme explícitamente ('sí', 'confirmo', 'perfecto') el pedido que ya le mostraste.",
      parameters: { type: "object", properties: {} },
    },
  },
];

export async function ejecutarHerramienta(ctx: Contexto, nombre: string, argsJson: string): Promise<unknown> {
  let args: unknown = {};
  try {
    args = argsJson ? JSON.parse(argsJson) : {};
  } catch {
    return { error: "Argumentos JSON inválidos" };
  }
  const validar = <T,>(s: z.ZodType<T, z.ZodTypeDef, unknown>) => {
    const r = s.safeParse(args);
    return r.success ? r.data : null;
  };
  switch (nombre) {
    case "buscar_productos": {
      const a = validar(ArgsBuscar);
      return a ? buscar_productos(ctx, a) : { error: "Falta 'consulta'" };
    }
    case "agregar_al_carrito": {
      const a = validar(ArgsAgregar);
      return a ? agregar_al_carrito(ctx, a) : { error: "Formato: {items:[{producto, cantidad, unidad}]} con cantidad mayor que cero" };
    }
    case "quitar_del_carrito": {
      const a = validar(ArgsQuitar);
      return a ? quitar_del_carrito(ctx, a) : { error: "Falta 'producto'" };
    }
    case "cambiar_cantidad": {
      const a = validar(ArgsCambiar);
      return a ? cambiar_cantidad(ctx, a) : { error: "Faltan 'producto' y 'cantidad'" };
    }
    case "sugerir_productos": {
      const a = validar(ArgsSugerir);
      return a ? sugerir_productos(ctx, a) : { error: "Formato: {items:[{producto, cantidad, unidad}]}" };
    }
    case "agregar_sugerencia":
      return agregar_sugerencia(ctx);
    case "abrir_menu": {
      const a = validar(ArgsMenu);
      return abrir_menu(ctx, a ?? {});
    }
    case "ver_carrito":
      return ver_carrito(ctx);
    case "vaciar_carrito":
      return vaciar_carrito(ctx);
    case "confirmar_pedido":
      return confirmar_pedido(ctx);
    default:
      return { error: `Herramienta desconocida: ${nombre}` };
  }
}
