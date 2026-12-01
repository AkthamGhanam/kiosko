// Parser local de pedidos en español: funciona sin IA y también sirve de red de seguridad.
// No sabe nada de un catálogo concreto: solo separa cantidades y nombres.
// "120 gr de avena, 2 cafés y un pan" ->
//   [{texto:"avena", valor:120, unidad:"g"}, {texto:"cafes", valor:2, unidad:null}, {texto:"pan", valor:1, unidad:null, articulo:true}]
// Pasar cada cantidad a la unidad en que se vende el producto es trabajo de lib/unidades.ts.
import { normalizar, quitarMuletillas } from "./texto";
import type { UnidadDicha } from "./unidades";

export type LineaInterpretada = {
  texto: string;
  valor: number;
  /** unidad que dijo el cliente; null si solo dijo el número */
  unidad: UnidadDicha;
  /** la cantidad salió de "un/una": vale 1 en lo que se vende por unidades, pero al peso no dice cuánto */
  articulo?: boolean;
  /** "un poquito de...": lo mínimo que se vende */
  minimo?: boolean;
};

const UNIDADES: Record<string, [Exclude<UnidadDicha, null>, number]> = {
  g: ["g", 1], gr: ["g", 1], grs: ["g", 1], gramo: ["g", 1], gramos: ["g", 1], grm: ["g", 1], glamo: ["g", 1], glamos: ["g", 1], gamo: ["g", 1], gamos: ["g", 1], gl: ["g", 1],
  k: ["kg", 1], kg: ["kg", 1], kgs: ["kg", 1], kilo: ["kg", 1], kilos: ["kg", 1], kilogramo: ["kg", 1], kilogramos: ["kg", 1],
  lb: ["lb", 1], lbs: ["lb", 1], libra: ["lb", 1], libras: ["lb", 1],
  l: ["l", 1], lt: ["l", 1], lts: ["l", 1], litro: ["l", 1], litros: ["l", 1],
  ml: ["ml", 1], mililitro: ["ml", 1], mililitros: ["ml", 1],
  unidad: ["u", 1], unidades: ["u", 1], und: ["u", 1], unds: ["u", 1], uds: ["u", 1],
  docena: ["u", 12], docenas: ["u", 12],
};

const NUMEROS: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  veinte: 20, veinticinco: 25, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  tes: 3, cuato: 4, cuatlo: 4, teinta: 30, tleinta: 30, cuaenta: 40, cualenta: 40, cincuena: 50,
  cien: 100, ciento: 100, tescientos: 300, tecientos: 300, trecientos: 300, tlescientos: 300, cuatocientos: 400, cuatlocientos: 400, ochocienos: 800, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400,
  cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900, mil: 1000,
};

const CONECTORES = new Set(["y", "e", "otros", "otro", "otras", "otra", "tambien", "ademas", "mas", "de", "del", "a", "ponme", "dame", "con"]);
const POCO = new Set(["poquito", "poquitico", "poco", "pizca", "toque", "chin"]);
const esMedio = (t: string | undefined) => t === "medio" || t === "media";

type Token = { t: string; i: number };
type Cantidad = { valor: number; unidad: UnidadDicha; usados: number; articulo?: boolean; minimo?: boolean };

function tokenizar(texto: string): string[] {
  return quitarMuletillas(texto)
    .replace(/(\d),(\d)/g, "$1.$2") // 1,5 kilos
    .replace(/(\d)(kg|kgs|kilos?|grs?|gramos?|glamos?|gamos?|g|ml|lts?|litros?|lbs?)\b/g, "$1 $2") // 120gr -> 120 gr
    .replace(/[,;]/g, " , ")
    .replace(/\.(\s|$)/g, " , ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Intenta leer una cantidad desde la posición i. Devuelve el valor, la unidad dicha y cuántos tokens consumió. */
function leerCantidad(tk: string[], i: number): Cantidad | null {
  let j = i;
  let valor: number | null = null;

  // "un poquito de canela", "una pizca de clavo": lo mínimo que se vende
  if ((tk[j] === "un" || tk[j] === "una") && POCO.has(tk[j + 1]) && tk[j + 2] !== "mas") return { valor: 0, unidad: null, usados: 2, minimo: true };
  if (POCO.has(tk[j]) && (tk[j + 1] === "de" || tk[j + 1] === "e")) return { valor: 0, unidad: null, usados: 1, minimo: true };
  // "kilo y medio", "litro y medio"
  if (UNIDADES[tk[j]] && ["kg", "l"].includes(UNIDADES[tk[j]][0]) && tk[j + 1] === "y" && esMedio(tk[j + 2])) return { valor: 1.5, unidad: UNIDADES[tk[j]][0], usados: 3 };
  // "media docena"
  if (esMedio(tk[j]) && UNIDADES[tk[j + 1]]?.[1] === 12) return { valor: 6, unidad: "u", usados: 2 };

  // fracciones de kilo o de litro: "medio kilo", "medio de maní", "un cuarto", "medio litro"
  let fraccion: number | null = null;
  if (esMedio(tk[j])) {
    fraccion = 0.5;
    j++;
  } else if ((tk[j] === "un" || tk[j] === "1") && tk[j + 1] === "cuarto") {
    fraccion = 0.25;
    j += 2;
  } else if (tk[j] === "cuarto") {
    fraccion = 0.25;
    j++;
  }
  if (fraccion !== null) {
    if (tk[j] === "de" && UNIDADES[tk[j + 1]]) j++;
    const u = UNIDADES[tk[j]]?.[0];
    if (u) j++;
    return { valor: fraccion, unidad: u === "l" || u === "lb" ? u : "kg", usados: j - i };
  }

  let articulo = false;
  if (/^\d+(\.\d+)?$/.test(tk[j])) {
    valor = parseFloat(tk[j]);
    j++;
  } else if (tk[j] in NUMEROS) {
    // secuencias tipo "ciento cincuenta", "setenta y cinco"
    let suma = 0;
    let k = j;
    while (k < tk.length && (tk[k] in NUMEROS || (tk[k] === "y" && tk[k + 1] in NUMEROS && suma > 0 && suma % 10 === 0 && suma < 100))) {
      if (tk[k] !== "y") suma += NUMEROS[tk[k]];
      k++;
    }
    // "un café", "una torta": artículo que vale 1 solo en lo que se vende por unidades
    articulo = (tk[j] === "un" || tk[j] === "una") && k === j + 1 && !UNIDADES[tk[k]];
    valor = suma;
    j = k;
  }
  if (valor === null || valor <= 0) return null;

  let unidad: UnidadDicha = null;
  if (UNIDADES[tk[j]]) {
    const [u, factor] = UNIDADES[tk[j]];
    unidad = u;
    valor *= factor;
    j++;
    if ((u === "kg" || u === "l") && tk[j] === "y" && esMedio(tk[j + 1])) {
      valor += 0.5; // "2 kilos y medio"
      j += 2;
    }
  }
  return { valor, unidad, usados: j - i, ...(articulo ? { articulo } : {}) };
}

export function interpretarPedido(texto: string): LineaInterpretada[] {
  const tk = tokenizar(texto);
  const cantidades: (Cantidad & { pos: number; fin: number })[] = [];
  for (let i = 0; i < tk.length; i++) {
    const c = leerCantidad(tk, i);
    if (c) {
      cantidades.push({ ...c, pos: i, fin: i + c.usados });
      i += c.usados - 1;
    }
  }
  const lineas: LineaInterpretada[] = [];
  cantidades.forEach((c, n) => {
    const hasta = n + 1 < cantidades.length ? cantidades[n + 1].pos : tk.length;
    let frase: Token[] = tk.slice(c.fin, hasta).map((t, k) => ({ t, i: c.fin + k }));
    // corta en la primera coma
    const coma = frase.findIndex((x) => x.t === ",");
    if (coma >= 0) frase = frase.slice(0, coma);
    // quita conectores al inicio y al final
    while (frase.length && CONECTORES.has(frase[0].t)) frase.shift();
    while (frase.length && CONECTORES.has(frase[frase.length - 1].t)) frase.pop();
    const textoProducto = frase.map((x) => x.t).join(" ").trim();
    if (textoProducto) lineas.push({ texto: textoProducto, valor: c.valor, unidad: c.unidad, ...(c.articulo ? { articulo: true } : {}), ...(c.minimo ? { minimo: true } : {}) });
  });
  return lineas;
}

/** Líneas con una cantidad de verdad (no las que salen de "un/una", que pueden ser cualquier frase). */
export const lineasFirmes = (texto: string) => interpretarPedido(texto).filter((l) => !l.articulo);

export type Intencion = "confirmar" | "cancelar" | "quitar" | "precio" | "catalogo" | "carrito" | "saludo" | "pedido" | "otro";

const RX = {
  // [rl]? tolera a quien no pronuncia la r: "pefecto", "pelfecto", "confimo", "colecto"
  confirmar: /\b(si|sip|co[nm]?fi[rl]?mo|co[nm]?fi[rl]?ma[rl]?|co[nm]?fi[rl]?mado|pe[rl]?fecto|dale|listo|co[rl]*ecto|de acue[rl]?do|ok|okey|okay|esta bien|asi esta bien|eso es todo|segu[rl]?o|cla[rl]?o|p[rl]?ocede|aja)\b/,
  negar: /\b(no|todavia no|espera|aun no)\b/,
  cancelar: /\b(cancela[rl]?|cancelalo|bo[rl]+a todo|bo[rl]?a todo|vacia[rl]?|empeza[rl]? de nuevo|olvidalo)\b/,
  quitar: /\b(quita[rl]?|quitame|elimina[rl]?|saca[rl]?|[rl]?eti[rl]?a|sin el|sin la)\b/,
  precio: /\b(cuanto (cuesta|cuestan|vale|valen|sale|salen|esta|estan)|p[rl]?ecio|a como (esta|estan|sale|salen|es)?|que p[rl]?ecio)\b/,
  catalogo: /\b(que (tienen|tienes|venden|vendes|hay)|catalogo|productos|menu|lista)\b/,
  // "cabrito": así transcribe el micrófono "carrito" a veces
  carrito: /\b(mi pedido|el pedido|ca[rl]+ito|ca[rl]?ito|cab[rl]ito|cuanto (es|va|llevo)|total|que (llevo|tengo|llevamos)|cuantos productos (tengo|llevo|van|hay en)|hasta ahora|hasta el momento)\b/,
  saludo: /\b(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|epa)\b/,
};

export function detectarIntencion(texto: string, esperandoConfirmacion: boolean): Intencion {
  const n = normalizar(texto);
  const lineas = lineasFirmes(texto);
  if (RX.cancelar.test(n)) return "cancelar";
  if (RX.quitar.test(n)) return "quitar";
  if (lineas.length) return "pedido";
  if (esperandoConfirmacion && RX.confirmar.test(n) && !RX.negar.test(n.replace(/\bno se\b/, ""))) return "confirmar";
  if (RX.precio.test(n)) return "precio";
  if (RX.carrito.test(n)) return "carrito";
  if (RX.catalogo.test(n)) return "catalogo";
  if (RX.saludo.test(n)) return "saludo";
  return "otro";
}

/** Texto del producto mencionado tras "quita el comino" o "cuánto cuesta la canela". */
export function productoMencionado(texto: string): string {
  return normalizar(texto)
    .replace(RX.quitar, " ")
    .replace(RX.precio, " ")
    .replace(/\b(hola|por favor|porfa|el kilo|kilo|la unidad|cada uno|cada una|de|del|la|el|los|las|me|mi|pedido|carrito|esta|estan|sale|salen|tienes|tiene|hay)\b/g, " ")
    .replace(/[,?.!]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "sí", "dale", "agrégalos", "ponme todo"... para aceptar una recomendación del asistente. */
export function aceptaSugerencia(texto: string): boolean {
  const n = normalizar(texto);
  if (/\b(no|nada|despues|luego)\b/.test(n) && !/\bno se\b/.test(n)) return false;
  return RX.confirmar.test(n) || /\b(ag[rl]?egal[oa]s?|agregame|ponmel[oa]s|todo|tod[oa]s|esos|esas|me l[oa]s llevo|vale)\b/.test(n);
}

/**
 * Cantidad dicha sin producto: "agrégale 1 kg más", "es 1,8 kg", "dame 50", "kilo".
 * Devuelve la primera cantidad, o null si no hay ninguna.
 */
export function cantidadSuelta(texto: string): { valor: number; unidad: UnidadDicha; minimo?: boolean } | null {
  const tk = tokenizar(texto);
  for (let i = 0; i < tk.length; i++) {
    const c = leerCantidad(tk, i);
    if (c && !c.articulo) return { valor: c.valor, unidad: c.unidad, ...(c.minimo ? { minimo: true } : {}) };
  }
  // "kilo" o "un kilo" solo (respuesta a "¿cuánto?")
  const resto = tk.filter((t) => t !== "," && !["dame", "ponme", "un", "uno", "una", "el", "la"].includes(t));
  if (resto.length === 1 && UNIDADES[resto[0]]) return { valor: UNIDADES[resto[0]][1], unidad: UNIDADES[resto[0]][0] };
  return null;
}

/** "agrégale", "súmale", "otro", "más": la cantidad se suma a lo que ya lleva. */
export function esAgregado(texto: string): boolean {
  return /\b(ag[rl]?ega(le|l[oa]|r|rle|me)?|suma(le|r|rle)?|otro|otra|otros|mas|aumenta(le)?)\b/.test(normalizar(texto));
}

/** "es 1,8 kg", "que sean 500", "déjalo en 300", "cámbialo a 200": la cantidad reemplaza la que lleva. */
export function esCambio(texto: string): boolean {
  return /\b(es|son|eran|sea|sean|deja(lo|la)? en|cambia(lo|la|le)? a|pon(lo|la|le) en|en vez de|no (es|son))\b/.test(normalizar(texto));
}

/** "dame 100 de cada producto", "de todo lo que tengas en el menú". */
export function pideDeTodo(texto: string): boolean {
  const n = normalizar(texto);
  return /\b(cada|todo|todos|toditos|uno de cada)\b/.test(n) && /\b(producto|productos|menu|tengas|tienes|tienen|hay|venta|vendes|venden|catalogo|uno)\b/.test(n);
}

/** "no", "no gracias", "todavía no": respuesta negativa sola. */
export function esNegativa(texto: string): boolean {
  return /^(no|nop|nope|no gracias|nada|nada mas|no por ahora|todavia no|aun no|no todavia|asi no|no no)$/.test(normalizar(texto).replace(/[.,!?]/g, "").trim());
}
