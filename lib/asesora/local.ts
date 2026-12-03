// Intérprete local de la asesora: sin red ni claves. Sirve de respaldo cuando el LLM no responde
// a tiempo y para el modo demo. Entiende las órdenes de pantalla más comunes en español; lo demás
// lo responde con una frase que vuelve a lo que la asesora puede hacer.
import { formatoDinero } from "../dinero";
import { normalizar } from "../texto";
import { categoriaCoincide, palabras, raiz } from "./catalogo";
import { ejecutarUI } from "./herramientas";
import type { LlamadaUI, ProductoVista, RespuestaTurno, VistaCatalogo } from "./tipos";

const ORDINALES: Record<string, number> = {
  primero: 1, primera: 1, uno: 1, una: 1, "1": 1,
  segundo: 2, segunda: 2, dos: 2, "2": 2,
  tercero: 3, tercera: 3, tercer: 3, tres: 3, "3": 3,
  cuarto: 4, cuarta: 4, cuatro: 4, "4": 4,
  ultimo: -1, ultima: -1,
};

const RE = {
  despedida: /\b(adios|chao|chau|hasta luego|nos vemos|eso es todo|nada mas|ya no necesito|me voy|bye)\b/,
  cerrar: /\b(cierra|cerrar|quita|quitalo|oculta|ocultar|esconde|ya no (quiero )?ver|volvamos|regresa|vuelve)\b/,
  mas: /\b(mas opciones|muestrame mas|otros|otras|siguientes?|que mas (hay|tienes)|ver mas)\b/,
  anterior: /\b(anteriores?|volver atras|los de antes)\b/,
  mostrar: /\b(muestr|ensen|ver |veo|que (tienes|hay|venden|vendes)|catalogo|opciones|productos|modelos|busco|necesito|quiero)/,
  baratos: /\b(mas baratos?|economicos?|baratos?)\b/,
  caros: /\b(mas caros?|premium|mejores)\b/,
  precioMax: /\b(?:menos de|hasta|maximo|por debajo de|no mas de)\s+(\d+(?:[.,]\d+)?)/,
  precioMin: /\b(?:mas de|desde|minimo|por encima de)\s+(\d+(?:[.,]\d+)?)/,
  ordinal: /\b(?:el|la|numero|tarjeta)\s+(primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|ultim[oa]|uno|dos|tres|cuatro|[1-4])\b/,
  saludo: /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|que tal)\b/,
};

/** Vocabulario de atributos del catálogo (colores, materiales…), para reconocerlos en la frase. */
function vocabulario(catalogo: ProductoVista[]) {
  return new Set(catalogo.flatMap((p) => p.atributos.flatMap(palabras)).map(raiz));
}

/** Convierte una frase en llamadas a herramientas. Pura y determinista: se prueba sin pantalla. */
export function interpretar(frase: string, catalogo: ProductoVista[], vista: VistaCatalogo): LlamadaUI[] {
  const t = ` ${normalizar(frase).replace(/[.,](?!\d)/g, " ")} `;
  if (RE.despedida.test(t)) return [{ nombre: "finalizar_conversacion", argumentos: {} }];
  if (vista.abierto && RE.cerrar.test(t)) return [{ nombre: "ocultar_catalogo", argumentos: {} }];
  if (vista.abierto && RE.anterior.test(t)) return [{ nombre: "cambiar_pagina", argumentos: { direccion: "anterior" } }];
  if (vista.abierto && RE.mas.test(t)) return [{ nombre: "cambiar_pagina", argumentos: { direccion: "siguiente" } }];

  const ord = t.match(RE.ordinal);
  if (vista.abierto && ord) return [{ nombre: "enfocar_producto", argumentos: { posicion: ORDINALES[ord[1]] ?? 1 } }];

  // filtros que se pueden decir en cualquier frase
  const voc = vocabulario(catalogo);
  const atributos = palabras(t).filter((w) => voc.has(raiz(w)));
  const num = (m: RegExpMatchArray | null) => (m ? Number(m[1].replace(",", ".")) : undefined);
  const precio_max = num(t.match(RE.precioMax));
  const precio_min = num(t.match(RE.precioMin));
  const orden = RE.baratos.test(t) ? "precio_asc" : RE.caros.test(t) ? "precio_desc" : undefined;
  const categoria = [...new Set(catalogo.map((p) => p.categoria))].find((c) => palabras(t).some((w) => categoriaCoincide({ categoria: c } as ProductoVista, w)));
  const hayFiltro = atributos.length || precio_max != null || precio_min != null || orden || categoria;

  // nombre de producto dicho tal cual: se enfoca si está en pantalla
  if (vista.abierto) {
    const enPantalla = catalogo.filter((p) => vista.visibles.includes(p.id));
    const nombrado = enPantalla.find((p) => palabras(p.nombre).filter((w) => w.length > 3).some((w) => palabras(t).some((x) => raiz(x) === raiz(w)) && !categoriaCoincide(p, w)));
    if (nombrado && !hayFiltro) return [{ nombre: "enfocar_producto", argumentos: { producto_id: nombrado.id } }];
  }

  const args = {
    ...(atributos.length ? { atributos } : {}),
    ...(precio_max != null ? { precio_max } : {}),
    ...(precio_min != null ? { precio_min } : {}),
    ...(orden ? { orden } : {}),
    ...(categoria ? { categoria } : {}),
  };
  if (vista.abierto && hayFiltro) return [{ nombre: "filtrar_catalogo", argumentos: args }];
  if (RE.mostrar.test(t) || hayFiltro) return [{ nombre: "mostrar_catalogo", argumentos: args }];
  return [];
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/** Respuesta completa del turno con el intérprete local (frases fijas, en español). */
export function responderLocal(frase: string, catalogo: ProductoVista[], vista: VistaCatalogo, primerTurno = false): RespuestaTurno {
  const llamadas = interpretar(frase, catalogo, vista);
  let v = vista;
  let finalizar = false;
  let ultimo: Record<string, unknown> = {};
  for (const l of llamadas) {
    const r = ejecutarUI(catalogo, v, l);
    v = r.vista;
    finalizar ||= r.finalizar;
    ultimo = r.paraModelo;
  }
  const n = llamadas[0]?.nombre;
  const t = normalizar(frase);
  let texto: string;
  if (!n) {
    texto = RE.saludo.test(t) || primerTurno ? "¡Hola! Soy tu asesora. Dime qué buscas y te lo muestro aquí al lado." : "Te ayudo con los productos de la tienda. ¿Quieres que te muestre lo que tenemos?";
  } else if (n === "finalizar_conversacion") {
    texto = "¡Gracias por venir! Que tengas un buen día.";
  } else if (n === "ocultar_catalogo") {
    texto = "Listo. ¿En qué más te ayudo?";
  } else if (ultimo.error) {
    texto = `No encuentro esa tarjeta. Hay ${v.visibles.length} en pantalla, dime el número.`;
  } else if (n === "enfocar_producto") {
    const p = catalogo.find((x) => x.id === v.foco)!;
    texto = `${p.nombre}: ${p.descripcion.split(".")[0].toLowerCase()}. Cuesta ${formatoDinero(p.precioCents, p.moneda)}.`;
  } else if (ultimo.aviso) {
    texto = n === "cambiar_pagina" ? "Esos son todos. ¿Quieres que filtre por color o precio?" : "No tengo justo eso, pero mira lo que sí hay. ¿Alguno te sirve?";
  } else {
    texto =
      v.total > v.visibles.length
        ? `Tengo ${v.total} opciones; aquí van ${v.visibles.length}. Dime un número o pídeme filtrar por color o precio.`
        : `Aquí ${plural(v.total, "está la opción", `tienes ${v.total} opciones`)}. ¿Te cuento de ${plural(v.total, "ella", "alguna")}?`;
  }
  return { texto, vista: v, finalizar, herramientas: llamadas.map((l) => l.nombre), proveedor: "local" };
}
