// Búsqueda y filtrado del catálogo de la asesora. Funciones puras: se usan igual en el servidor
// (con el catálogo de la cuenta) y en el navegador (modo demo), y se prueban sin pantalla.
import { normalizar, similitudFlexible } from "../texto";
import { POR_PAGINA, type Filtros, type ProductoVista, type VistaCatalogo } from "./tipos";

const VACIAS = new Set(
  "el la los las un una unos unas de del al a en y o para por con sin que me mi tu su lo le les se es son hay tienes tiene tienen quiero ver muestrame muestra ensename busco algo algun alguna color colores tipo talla".split(" "),
);

/**
 * Raíz de una palabra para comparar sin género ni número: negro/negras -> "negr", azules -> "azul".
 * No es un lematizador: basta para atributos cortos (colores, materiales, tallas).
 */
export function raiz(palabra: string): string {
  let w = normalizar(palabra);
  if (w.length > 4 && /[lnrsdz]es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 4 && /[aeiou]s$/.test(w)) w = w.slice(0, -1);
  if (w.length > 3 && /[aoe]$/.test(w)) w = w.slice(0, -1);
  return w;
}

export const palabras = (s: string) =>
  normalizar(s)
    .replace(/[.,]/g, " ")
    .split(" ")
    .filter((w) => w.length > 1 && !VACIAS.has(w));

function coincide(a: string, b: string) {
  const ra = raiz(a);
  const rb = raiz(b);
  return ra === rb || (ra.length > 3 && rb.length > 3 && similitudFlexible(ra, rb) >= 0.84);
}

function tokensProducto(p: ProductoVista): string[] {
  return [...palabras(p.nombre), ...palabras(p.categoria), ...palabras(p.descripcion), ...p.atributos.flatMap(palabras)];
}

/** Cuántas palabras de la consulta aparecen en el producto (0 = nada que ver). */
export function puntaje(p: ProductoVista, consulta: string): number {
  const q = palabras(consulta);
  if (!q.length) return 0;
  const t = tokensProducto(p);
  // el nombre pesa doble: "muéstrame las mochilas" debe traer mochilas antes que algo que "va con mochila"
  const nombre = palabras(p.nombre);
  return q.reduce((s, w) => s + (nombre.some((x) => coincide(w, x)) ? 2 : t.some((x) => coincide(w, x)) ? 1 : 0), 0);
}

/** true si el producto tiene TODOS los atributos pedidos ("negro" y "cuero"). */
export function tieneAtributos(p: ProductoVista, atributos: string[]): boolean {
  const t = tokensProducto(p);
  return atributos.flatMap(palabras).every((a) => t.some((x) => coincide(a, x)));
}

export function categoriaCoincide(p: ProductoVista, categoria: string): boolean {
  const c = palabras(categoria);
  const pc = palabras(p.categoria);
  return c.length > 0 && c.every((w) => pc.some((x) => coincide(w, x)));
}

/** Aplica los filtros y devuelve la lista completa ordenada. */
export function filtrar(catalogo: ProductoVista[], f: Filtros): ProductoVista[] {
  let xs = catalogo.map((p) => ({ p, s: f.busqueda ? puntaje(p, f.busqueda) : 0 }));
  if (f.busqueda && palabras(f.busqueda).length) xs = xs.filter((x) => x.s > 0);
  if (f.categoria) xs = xs.filter((x) => categoriaCoincide(x.p, f.categoria!));
  if (f.atributos?.length) xs = xs.filter((x) => tieneAtributos(x.p, f.atributos!));
  if (f.precioMinCents != null) xs = xs.filter((x) => x.p.precioCents >= f.precioMinCents!);
  if (f.precioMaxCents != null) xs = xs.filter((x) => x.p.precioCents <= f.precioMaxCents!);
  const orden = f.orden ?? "relevancia";
  xs.sort((a, b) =>
    orden === "precio_asc" ? a.p.precioCents - b.p.precioCents : orden === "precio_desc" ? b.p.precioCents - a.p.precioCents : b.s - a.s,
  );
  return xs.map((x) => x.p);
}

/** Recalcula la vista (página visible, total, foco válido) a partir de filtros y página. */
export function armarVista(catalogo: ProductoVista[], filtros: Filtros, pagina = 0, foco: string | null = null): VistaCatalogo {
  const todos = filtrar(catalogo, filtros);
  const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
  const pag = Math.min(Math.max(0, pagina), paginas - 1);
  const visibles = todos.slice(pag * POR_PAGINA, pag * POR_PAGINA + POR_PAGINA).map((p) => p.id);
  return { abierto: true, filtros, visibles, total: todos.length, pagina: pag, foco: foco && visibles.includes(foco) ? foco : null };
}
