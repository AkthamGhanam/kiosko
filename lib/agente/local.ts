// El asistente sin IA: intérprete local de reglas (en español). Es el respaldo cuando no hay claves
// o la IA falla. No conoce ninguna tienda en concreto: trabaja con el catálogo y el perfil de la cuenta.
import { detectarIntencion, interpretarPedido, productoMencionado, aceptaSugerencia, cantidadSuelta, esAgregado, esCambio, esNegativa, pideDeTodo, type LineaInterpretada } from "../interpretar";
import { buscarProducto } from "../buscar";
import { fonetica, normalizar } from "../texto";
import { queDesea, responderCharla } from "../charla";
import { alcanza, type ProductoKiosko } from "../pedidos";
import { convertir, desdeMilesimas, formatoCantidad, preguntaCantidad, reglaDe, unidadCorta } from "../unidades";
import {
  agregar_al_carrito,
  agregar_sugerencia,
  buscarConCorreccion,
  cambiar_cantidad,
  confirmar_pedido,
  precioDe,
  quitar_del_carrito,
  sugerir_productos,
  vaciar_carrito,
  ver_carrito,
  type Contexto,
} from "./herramientas";

const lista = (xs: string[], y = "y") => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${y} ${xs[xs.length - 1]}`);
const minus = (s: string) => s.toLowerCase();

/** Frases del respaldo local según el trato de la cuenta (tú o usted). */
function voz(ctx: Contexto) {
  const usted = ctx.perfil.trato === "usted";
  return {
    confirmo: usted ? "¿Se lo confirmo?" : "¿Te lo confirmo?",
    desea: queDesea(ctx.perfil),
    tocalo: usted ? "Tóquelo en el menú." : "Tócalo en el menú.",
    cualQuiere: usted ? "¿Cuál desea?" : "¿Cuál quieres?",
    losAgrego: usted ? "¿Se los agrego?" : "¿Te los agrego?",
    loAgrego: usted ? "¿Se lo agrego?" : "¿Te lo agrego?",
    noEntendi: usted ? "No le entendí." : "No te entendí.",
    pedido: usted ? "su pedido" : "tu pedido",
    llevas: usted ? "Lleva" : "Llevas",
    aunNada: usted ? "Aún no lleva nada." : "Aún no llevas nada.",
    digame: usted ? "dígame el producto y la cantidad" : "dime el producto y la cantidad",
  };
}

function explicarProblemas(ctx: Contexto, problemas: Record<string, unknown>[]): string {
  const v = voz(ctx);
  const frases: string[] = [];
  for (const p of problemas) {
    if (p.problema === "no_existe") {
      const sug = (p.sugerencias as string[]) ?? [];
      frases.push(sug.length ? `No tengo "${p.pedido}". ¿Quizás ${lista(sug.map(minus), "o")}?` : `No tengo "${p.pedido}"; abrí el menú para ver lo que hay.`);
    } else if (p.problema === "ambiguo") {
      frases.push(`Tengo varios: ${lista((p.opciones as string[]).map(minus), "o")}. ${v.cualQuiere}`);
    } else if (p.problema === "sin_stock") {
      const alt = (p.alternativas as string[]) ?? [];
      const queda = p.agotado ? `${p.pedido} se agotó` : `De ${minus(String(p.pedido))} solo quedan ${String(p.disponibles).replace(/\.$/, "")}`;
      frases.push(queda + (alt.length ? `; también hay ${lista(alt.map(minus))}.` : "."));
    } else if (p.problema === "falta_cantidad") {
      frases.push(`${p.pregunta} de ${minus(String(p.pedido))}`.replace("? de ", " de ") + "?");
    } else if (p.problema === "otra_unidad") {
      frases.push(`${p.pedido} se vende por ${p.se_vende_por}. ¿Cuánto?`);
    }
  }
  return frases.join(" ");
}

/** "Cuesta $3.90 / ud." (sin doble punto cuando la unidad ya termina en punto) */
const cuesta = (p: ProductoKiosko) => `Cuesta ${precioDe(p).replace(/\.$/, "")}.`;

/** "¿Cuántos gramos de comino?", "¿Cuántas unidades de café?" */
const preguntar = (p: ProductoKiosko) => `${preguntaCantidad(p.unidad).replace("?", "")} de ${minus(p.nombre)}?`;

/**
 * Producto nombrado dentro de una frase ("¿para qué sirve la linaza?", "la avena que sean 500"),
 * tolerando la pronunciación. Primero se busca el nombre completo; si no está, gana el producto que
 * tenga más palabras de su nombre en la frase, siempre que no haya empate ("maní" son varios).
 */
function productoEnTexto(productos: ProductoKiosko[], texto: string) {
  const f = ` ${fonetica(texto)} `;
  let mejor: { p: ProductoKiosko; largo: number } | null = null;
  for (const p of productos) {
    const nombre = fonetica(p.nombre);
    if (nombre.length > 2 && (f.includes(` ${nombre} `) || f.includes(` ${nombre}s `)) && (!mejor || nombre.length > mejor.largo)) mejor = { p, largo: nombre.length };
  }
  if (mejor) return mejor.p;
  const dichas = new Set(f.trim().split(" "));
  let lider: { p: ProductoKiosko; n: number } | null = null;
  let empate = false;
  for (const p of productos) {
    const propias = normalizar(p.nombre).split(" ").filter((w) => w.length > 2 && !PALABRAS_VACIAS.has(w)).map(fonetica);
    const n = propias.filter((w) => dichas.has(w) || dichas.has(`${w}s`) || (w.endsWith("s") && dichas.has(w.slice(0, -1)))).length;
    if (!n) continue;
    if (!lider || n > lider.n) {
      lider = { p, n };
      empate = false;
    } else if (n === lider.n) empate = true;
  }
  return lider && !empate ? lider.p : null;
}

const RX_CONSEJO =
  /\b(recomienda[s]?|recomiendame|recomendas|recomendacion|consejo|aconseja[s]?|aconsejame|ayuda|ayudame|ayudar|sugie[rl]e[s]?|sugerencia|que (necesito|llevo|compro|me llevo)|no se que (llevar|comprar|pedir)|que me (ofreces|ofrece)|algo (para|de|con)|(tienes?|tienen|hay|quiero|quisiera|dame|deme|busco) algo)\b/;
const RX_USO = /\b(pa[rl]?a que si[rl]?ve|como (se )?usa|como (lo |la )?uso|que es (el |la )?|que trae|que tiene|de que es|pa[rl]?a que es|que hago con)\b/;
const PALABRAS_VACIAS = new Set(["para", "algo", "que", "una", "uno", "unos", "unas", "con", "sin", "los", "las", "del", "por", "mas", "muy", "hacer", "preparar", "quiero", "necesito", "busco", "tienes", "tiene", "hay", "recomiendas", "recomienda", "recomiendame", "consejo", "ayuda", "ayudame", "llevar", "comprar", "pedir", "favor", "hola", "me", "se", "no", "si", "mi", "tu", "de", "el", "la", "un", "es", "en", "lo", "le", "al", "y", "o", "a"]);

/**
 * Vendedor sin IA: busca en nombres, categorías y descripciones las palabras del cliente
 * ("algo dulce", "para una fiesta") y deja una recomendación en pantalla.
 */
function recomendar(ctx: Contexto, mensaje: string): string | null {
  const v = voz(ctx);
  const palabras = normalizar(mensaje).split(" ").filter((w) => w.length > 2 && !PALABRAS_VACIAS.has(w));
  if (!palabras.length) return null;
  const puntuados = ctx.productos
    .filter((p) => alcanza(p, reglaDe(p.unidad).min))
    .map((p) => {
      const donde = ` ${normalizar(`${p.nombre} ${p.categoria} ${p.descripcion}`)} `;
      return { p, n: palabras.filter((w) => donde.includes(` ${w}`)).length };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4);
  if (!puntuados.length) return null;
  const r = sugerir_productos(ctx, { items: puntuados.map((x) => ({ producto: x.p.nombre })) });
  if (!r.sugerencia.length) return null;
  return `Tengo ${lista(r.sugerencia.map((s) => minus(s.producto)))}. ${r.sugerencia.length === 1 ? v.loAgrego : v.losAgrego}`;
}

function abrirMenu(ctx: Contexto, categoria?: string) {
  ctx.abrirMenu = true;
  ctx.categoriaMenu = categoria || undefined;
}

/** Aplica una cantidad dicha sin producto al producto nombrado, o al último del pedido. */
function ajustarCantidadSuelta(ctx: Contexto, mensaje: string, c: NonNullable<ReturnType<typeof cantidadSuelta>>): string {
  const v = voz(ctx);
  const enPedido = ctx.productos.filter((p) => ctx.carrito.some((i) => i.productoId === p.id));
  // "la avena que sean 500": primero se busca entre lo que ya lleva
  const nombrado = productoEnTexto(enPedido, mensaje) ?? productoEnTexto(ctx.productos, mensaje);
  const ultimo = ctx.carrito.length ? ctx.productos.find((p) => p.id === ctx.carrito[ctx.carrito.length - 1].productoId) : undefined;
  const destino = nombrado ?? (esAgregado(mensaje) || esCambio(mensaje) ? ultimo : undefined);
  if (!destino) {
    abrirMenu(ctx);
    return `¿De qué producto? ${v.tocalo}`;
  }
  const yaLleva = ctx.carrito.find((i) => i.productoId === destino.id)?.cantidad ?? 0;
  if (yaLleva && esCambio(mensaje) && !esAgregado(mensaje) && !c.minimo) {
    const r = cambiar_cantidad(ctx, { producto: destino.nombre, cantidad: c.valor, unidad: c.unidad });
    if (r.cambiado) return `Listo, ${minus(destino.nombre)} en ${r.cantidad}. ${v.confirmo}`;
    if (r.problema === "minimo") return `Lo mínimo son ${r.minimo}. ¿Lo dejo en ${r.minimo} o lo quito?`;
    if (r.problema === "otra_unidad") return `${destino.nombre} se vende por ${unidadCorta(destino.unidad)}. ¿Cuánto?`;
    return `De ${minus(destino.nombre)} solo quedan ${(r as { disponibles?: string }).disponibles}.`;
  }
  const r = agregar_al_carrito(ctx, { items: [{ producto: destino.nombre, cantidad: c.minimo ? undefined : c.valor, unidad: c.unidad, minimo: c.minimo }] });
  if (!r.agregados.length) return explicarProblemas(ctx, r.problemas) || "No pude agregarlo.";
  const total = ctx.carrito.find((i) => i.productoId === destino.id)?.cantidad ?? 0;
  return `Listo, ${minus(destino.nombre)} ahora en ${formatoCantidad(total, destino.unidad)}. ${v.confirmo}`;
}

/**
 * Memoria corta: si el asistente acaba de preguntar la cantidad de un producto ("¿Cuántos gramos de
 * comino?") y el cliente responde solo con la cantidad ("doscientos"), se entiende que es de ese producto.
 */
function completarConContexto(ctx: Contexto, mensaje: string, historial: { rol: string; texto: string }[]) {
  if (interpretarPedido(mensaje).some((l) => !l.articulo)) return mensaje;
  const ultima = [...historial].reverse().find((m) => m.rol === "asistente");
  if (!ultima || !/cu[aá]nt[oa]s? /i.test(ultima.texto)) return mensaje;
  const p = productoEnTexto(ctx.productos, ultima.texto);
  if (!p) return mensaje;
  const conProducto = `${mensaje} de ${p.nombre}`;
  if (interpretarPedido(conProducto).length) return conProducto;
  const c = cantidadSuelta(mensaje); // "kilo", "una docena"
  return c ? `${c.valor} ${c.unidad ?? ""} de ${p.nombre}` : mensaje;
}

/**
 * Líneas del pedido que de verdad nombran algo del catálogo. Las que salen de "un/una"
 * ("dame un momento", "eres una máquina") solo cuentan si lo que sigue es un producto.
 */
function lineasDelPedido(ctx: Contexto, mensaje: string): LineaInterpretada[] {
  return interpretarPedido(mensaje).filter((l) => !l.articulo || buscarConCorreccion(l.texto, ctx.productos).tipo !== "ninguno");
}

export async function responderLocal(ctx: Contexto, mensajeOriginal: string, historial: { rol: string; texto: string }[] = []): Promise<string> {
  const v = voz(ctx);
  const mensaje = completarConContexto(ctx, mensajeOriginal, historial);

  // 1. ¿acepta la recomendación pendiente?
  if (ctx.sugerencia.length && aceptaSugerencia(mensaje)) {
    const r = agregar_sugerencia(ctx);
    return r.agregados.length ? `Listo, agregados. ${v.confirmo}` : "Ya no queda de esos productos.";
  }

  // "no" solo: rechaza la recomendación o la confirmación, sin abrir el menú
  if (esNegativa(mensaje)) {
    const ultima = [...historial].reverse().find((m) => m.rol === "asistente")?.texto ?? "";
    const habia = ctx.sugerencia.length > 0;
    ctx.sugerencia = [];
    if (habia || !ctx.carrito.length) return `Está bien. ${v.desea}`;
    if (/algo m[aá]s/i.test(ultima)) return `Listo. ${v.confirmo}`;
    return "Está bien, no lo confirmo. ¿Qué cambio?";
  }

  // "dame uno de cada producto", "de todo lo del menú"
  if (pideDeTodo(mensaje)) {
    const c = cantidadSuelta(mensaje);
    const items = ctx.productos
      .map((p) => {
        const conv = c && !c.minimo ? convertir(p.unidad, c.valor, c.unidad) : null;
        return { p, mil: conv?.ok ? Math.max(conv.mil, reglaDe(p.unidad).min) : reglaDe(p.unidad).min };
      })
      .filter(({ p, mil }) => alcanza(p, mil + (ctx.carrito.find((i) => i.productoId === p.id)?.cantidad ?? 0)));
    const r = agregar_al_carrito(ctx, { items: items.map(({ p, mil }) => ({ producto: p.nombre, ...desdeMilesimas(mil, p.unidad) })) });
    ctx.abrirMenu = false;
    ctx.sugerencia = [];
    return r.agregados.length ? `Agregué ${r.agregados.length} productos. ${v.confirmo}` : "No queda suficiente de ninguno.";
  }

  const lineas = lineasDelPedido(ctx, mensaje);
  const base = detectarIntencion(mensaje, ctx.esperandoConfirmacion && ctx.carrito.length > 0);
  // "dame un café y una torta": no hay un número, pero sí productos pedidos con "un/una"
  const intencion = lineas.length && (base === "otro" || base === "saludo" || base === "catalogo" || base === "pedido") ? "pedido" : base === "pedido" ? "otro" : base;

  // cantidad sin producto: "agrégale 1 kg más", "es 1,8 kg", "al pedido de maní agrégale 1 kg"
  if (intencion !== "pedido" && intencion !== "quitar" && intencion !== "cancelar" && intencion !== "precio" && intencion !== "confirmar") {
    const c = cantidadSuelta(mensaje);
    if (c) {
      ctx.sugerencia = [];
      return ajustarCantidadSuelta(ctx, mensaje, c);
    }
  }

  // 2. charla: "¿cómo estás?", "¿quién eres?", "gracias", insultos o temas fuera de la tienda
  if (intencion === "otro" || intencion === "saludo") {
    const charla = responderCharla(mensaje, ctx.perfil);
    if (charla) {
      ctx.sugerencia = [];
      return charla;
    }
  }

  // 3. vendedor: "¿para qué sirve X?", "¿qué me recomiendas?", "busco algo dulce"
  if (intencion === "otro" || intencion === "saludo" || intencion === "catalogo") {
    const n = normalizar(mensaje);
    const nombrado = productoEnTexto(ctx.productos, mensaje);
    if (nombrado && RX_USO.test(n)) {
      ctx.sugerencia = [];
      return `${nombrado.nombre}${nombrado.descripcion ? `: ${nombrado.descripcion.replace(/[.\s]+$/, "")}` : ""}. ${cuesta(nombrado)} ${preguntar(nombrado)}`;
    }
    if (RX_CONSEJO.test(n) || RX_USO.test(n)) {
      const r = recomendar(ctx, mensaje);
      if (r) return r;
      ctx.sugerencia = [];
      abrirMenu(ctx);
      return ctx.perfil.trato === "usted" ? "¿Qué está buscando? Aquí está el menú." : "¿Qué estás buscando? Aquí está el menú.";
    }
  }
  ctx.sugerencia = [];

  switch (intencion) {
    case "pedido": {
      const r = agregar_al_carrito(ctx, { items: lineas.map((l) => ({ producto: l.texto, cantidad: l.minimo ? undefined : l.valor, unidad: l.unidad, articulo: l.articulo, minimo: l.minimo })) });
      const problemas = explicarProblemas(ctx, r.problemas);
      const minimo = r.ajustados?.length ? `Puse ${lista(r.ajustados.map((a) => `${a.minimo} de ${minus(a.producto)}`))}, es lo mínimo. ` : "";
      if (!r.agregados.length) return problemas || `No entendí qué producto. Abrí el menú: ${v.tocalo.toLowerCase()}`;
      if (!problemas) return minimo ? `${minimo}${v.confirmo}` : `Listo. ${v.confirmo}`;
      return `Agregué ${lista(r.agregados.map((a) => minus(a.producto)))}. ${minimo}${problemas}`;
    }
    case "confirmar": {
      const r = await confirmar_pedido(ctx);
      if (!r.ok) return `No pude cerrar el pedido: ${r.motivo}`;
      return ""; // la frase del total la arma el servidor con los datos reales
    }
    case "cancelar":
      vaciar_carrito(ctx);
      return `Listo, pedido vacío. ${v.desea}`;
    case "quitar": {
      const r = quitar_del_carrito(ctx, { producto: productoMencionado(mensaje) || mensaje });
      if (!r.quitado) return `Ese producto no está en ${v.pedido}.`;
      return r.carrito.vacio ? `Quité ${minus(r.quitado)}. Pedido vacío.` : `Quité ${minus(r.quitado)}. ${v.confirmo}`;
    }
    case "precio": {
      const q = productoMencionado(mensaje);
      const r = buscarProducto(q, ctx.productos);
      if (r.tipo === "exacto") {
        const p = r.producto;
        return alcanza(p, reglaDe(p.unidad).min) ? `${p.nombre}: ${cuesta(p).toLowerCase()} ${preguntar(p)}` : `${p.nombre} se agotó por hoy.`;
      }
      if (r.tipo === "ambiguo") {
        abrirMenu(ctx, r.opciones[0]?.categoria);
        return `${lista(r.opciones.map((p) => `${p.nombre} a ${precioDe(p)}`)).replace(/\.$/, "")}. ${v.cualQuiere}`;
      }
      abrirMenu(ctx);
      return "No lo tengo. Aquí está el menú.";
    }
    case "carrito": {
      const c = ver_carrito(ctx);
      return c.vacio ? `${v.aunNada} ${v.desea}` : `${v.llevas} ${lista(c.lineas.map((l) => `${l.cantidad} de ${minus(l.producto)}`))}. Son ${c.total}. ${v.confirmo}`;
    }
    case "catalogo":
      abrirMenu(ctx);
      return `Aquí está el menú. ${v.desea}`;
    case "saludo":
      return `¡Hola! ${v.desea}`;
    default: {
      // ¿nombró un producto sin decir cuánto? "quiero maní salado"
      const q = productoMencionado(mensaje).replace(/\b(quiero|dame|ponme|deme|quisiera|me das|necesito|un poco|poquito|regalame|vendeme)\b/g, " ").trim();
      if (q) {
        const r = buscarProducto(q, ctx.productos);
        if (r.tipo === "exacto") return preguntar(r.producto);
        if (r.tipo === "ambiguo") {
          abrirMenu(ctx, r.opciones[0]?.categoria);
          return `Tengo ${lista(r.opciones.map((p) => minus(p.nombre)), "o")}. ${v.cualQuiere}`;
        }
      }
      // producto nombrado dentro de una frase: "es lo más parecido a maní de chocolate"
      const enTexto = productoEnTexto(ctx.productos, mensaje);
      if (enTexto) return preguntar(enTexto);
      abrirMenu(ctx);
      if (ctx.esperandoConfirmacion && ctx.carrito.length) return `${v.noEntendi} ¿Confirmo el pedido?`;
      return `${v.noEntendi} ${v.tocalo.replace(/\.$/, "")} o ${v.digame}.`;
    }
  }
}
