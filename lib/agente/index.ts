// Cerebro del asistente del kiosko: intenta con los LLM configurados (Groq -> Gemini) y si no hay
// claves o fallan, responde el intérprete local. El resultado siempre lo valida el servidor.
//
// Nada de lo que dice o sabe está fijo en el código: el nombre, el tono, el idioma, el trato, las
// indicaciones, la información de la empresa y el catálogo salen del perfil y del inventario de la
// cuenta que inició sesión (lo que esa empresa cargó en ANA). Otra cuenta, otro asistente.
// El perfil que llega aquí ya trae lo que la empresa cambió solo para su kiosko (lib/personalizacion.ts).
import { completar, proveedoresActivos, type MensajeLLM } from "../llm";
import { formatoTotales } from "../dinero";
import { aceptaSugerencia, detectarIntencion } from "../interpretar";
import { frases, parrafoEmpresa, type Perfil } from "../ana/perfil";
import { unidadCorta } from "../unidades";
import { DEFINICIONES, agregar_sugerencia, confirmar_pedido, ejecutarHerramienta, ver_carrito, type Contexto } from "./herramientas";
import { responderLocal } from "./local";
import type { AsistenteBody, ItemCarrito } from "../esquemas";
import type { Factura, LineaRechazada, ProductoKiosko } from "../pedidos";

export type RespuestaAgente = {
  respuesta: string;
  carrito: ItemCarrito[];
  esperandoConfirmacion: boolean;
  factura?: Factura;
  rechazadas?: LineaRechazada[];
  sugerencia: ItemCarrito[];
  abrirMenu: boolean;
  categoriaMenu?: string;
  proveedor: string;
};

const IDIOMAS = { es: "español", en: "inglés", pt: "portugués", auto: "el mismo idioma en que te hable el cliente" } as const;

/** Catálogo de la cuenta para el modelo: nombres por categoría, con unidad y una descripción corta. */
function catalogoPara(productos: ProductoKiosko[]): string {
  if (!productos.length) return "(la empresa todavía no tiene productos cargados; dilo con amabilidad si piden algo)";
  const conDetalle = productos.length <= 80;
  const porCategoria = new Map<string, string[]>();
  for (const p of productos.slice(0, 400)) {
    const detalle = conDetalle && p.descripcion ? `: ${p.descripcion.slice(0, 90)}` : "";
    const fila = `${p.nombre} (por ${unidadCorta(p.unidad)}${detalle})`;
    porCategoria.set(p.categoria || "Otros", [...(porCategoria.get(p.categoria || "Otros") ?? []), fila]);
  }
  return [...porCategoria.entries()].map(([c, xs]) => `- ${c}: ${xs.join("; ")}`).join("\n");
}

export function promptSistema(ctx: Contexto) {
  const p: Perfil = ctx.perfil;
  const c = ver_carrito(ctx);
  const fr = frases(p);
  const donde = p.empresa ? `del kiosko de autoservicio de ${p.empresa}` : "de un kiosko de autoservicio";
  return `Eres ${p.asistente}, ${p.rol ? `${p.rol} y ` : ""}asistente de ventas ${donde}. Atiendes en persona a los clientes que están frente a la pantalla y tomas su pedido.

Lo que sabes de la empresa (úsalo como conocimiento propio, sin mencionar que son datos): ${parrafoEmpresa(p)}

Cómo hablas:
- Idioma: ${IDIOMAS[p.idioma]}.${p.pais ? ` La empresa está en ${p.pais}: usa las expresiones y la moneda de ahí.` : ""}
- Trato: ${p.trato === "usted" ? "de usted" : "de tú"}.${p.tono ? ` Tono: ${p.tono.toLowerCase()}.` : ""}
- ${p.largo === "normal" ? "Responde con una o dos frases (unas 35 palabras como mucho): se dice en voz alta." : "Responde con UNA frase corta (unas 15 palabras como mucho): se dice en voz alta y el cliente quiere ir rápido."} Sin listas, sin markdown, sin repetir lo que dijo el cliente.${p.saludo ? `\n- Si saludas, usa: "${p.saludo}".` : ""}${p.indicaciones ? `\n- Indicaciones de la empresa: ${p.indicaciones}.` : ""}

Lo que dice el cliente viene de un micrófono y puede venir mal transcrito, con muletillas o mal pronunciado. Interpreta con buena fe y pasa el nombre del producto tal cual a las herramientas: ellas toleran esos errores.

Reglas:
- Vendes únicamente lo que hay en el catálogo de abajo. Nunca inventes productos, precios, existencias ni datos de la empresa. Para precio y disponibilidad usa buscar_productos.
- Para pedir usa agregar_al_carrito con el producto y la cantidad como la dijo el cliente (con su unidad si la dijo). La herramienta convierte a la unidad de cada producto; si avisa que falta la cantidad o que se vende de otra forma, pregúntaselo al cliente en una frase.
- Después de agregar, si todo salió bien, di: "${fr.confirmar}".
- Si una herramienta reporta un problema (no existe, es ambiguo, no alcanzan las existencias), explícalo en una frase y ofrece las opciones que devolvió.
- No digas totales ni precios que no vengan de una herramienta. El total se ve en pantalla. No digas datos de pago.
- Llama a confirmar_pedido solo cuando el cliente confirme un pedido que ya le mostraste.
- Vendedor: si el cliente cuenta qué necesita, qué va a preparar o pide un consejo, elige del catálogo lo que le sirve y llama a sugerir_productos; luego recomiéndaselo en una frase y pregunta si lo agregas. Si acepta, llama a agregar_sugerencia. Si no dice qué busca, pregúntaselo.
- Si pregunta por la empresa (horario, ubicación, contacto, qué ofrecen), responde con lo que sabes de ella; si no lo sabes, dilo y vuelve al pedido.
- Usa la conversación anterior: "ponme eso", "lo mismo pero más" se refieren a lo que se habló.
- Charla, cumplidos o insultos: responde en una frase amable y vuelve al pedido. Temas ajenos a la empresa: di que no puedes ayudar con eso y vuelve al pedido.
- No des consejos médicos, legales ni financieros.
- Si no entiendes lo que pide, llama a abrir_menu y dile que puede tocar los productos en pantalla.

Catálogo:
${catalogoPara(ctx.productos)}

Carrito actual: ${c.vacio ? "vacío" : c.lineas.map((l) => `${l.cantidad} de ${l.producto}`).join(", ") + `; total ${c.total}`}.
${ctx.confirmacionPermitida ? "Ya le pediste confirmación al cliente." : ""}
${ctx.sugerencia.length ? "Hay una recomendación tuya en pantalla esperando que el cliente la acepte." : ""}`.trim();
}

/** El kiosko manda el historial con el mensaje actual al final: se quita para no repetirlo. */
function historialSinRepetir(body: AsistenteBody) {
  const h = [...body.historial];
  const ultimo = h[h.length - 1];
  if (ultimo && ultimo.rol === "cliente" && ultimo.texto.trim() === body.mensaje.trim()) h.pop();
  return h;
}

async function conLLM(ctx: Contexto, body: AsistenteBody): Promise<{ texto: string; proveedor: string } | null> {
  const proveedores = proveedoresActivos();
  for (const p of proveedores) {
    const respaldo = { carrito: [...ctx.carrito], esperando: ctx.esperandoConfirmacion, sugerencia: [...ctx.sugerencia] };
    try {
      const mensajes: MensajeLLM[] = [
        { role: "system", content: promptSistema(ctx) },
        ...historialSinRepetir(body).slice(-12).map((m) => ({ role: m.rol === "cliente" ? ("user" as const) : ("assistant" as const), content: m.texto })),
        { role: "user", content: body.mensaje },
      ];
      for (let paso = 0; paso < 5; paso++) {
        const r = await completar(p, mensajes, DEFINICIONES);
        if (!r.tool_calls) return { texto: (r.content ?? "").trim(), proveedor: p.id };
        mensajes.push({ role: "assistant", content: r.content ?? null, tool_calls: r.tool_calls });
        for (const call of r.tool_calls) {
          const out = await ejecutarHerramienta(ctx, call.function.name, call.function.arguments);
          mensajes.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(out) });
        }
        // el pedido ya quedó registrado: no se reintenta con otro proveedor
        if (ctx.factura) return { texto: "", proveedor: p.id };
      }
      return { texto: "", proveedor: p.id };
    } catch (e) {
      if (ctx.factura) return { texto: "", proveedor: p.id };
      console.warn(`[asistente] ${p.id} falló, probando el siguiente:`, (e as Error).message);
      ctx.carrito = respaldo.carrito;
      ctx.esperandoConfirmacion = respaldo.esperando;
      ctx.sugerencia = respaldo.sugerencia;
      ctx.abrirMenu = false;
    }
  }
  return null;
}

/**
 * Responde un mensaje del cliente. `cuenta`, `perfil` y `productos` son los de la sesión:
 * el asistente no puede ver ni vender nada de otra cuenta.
 */
export async function responder(body: AsistenteBody, datos: { cuenta: string; perfil: Perfil; productos: ProductoKiosko[] }): Promise<RespuestaAgente> {
  const { productos } = datos;
  const ctx: Contexto = {
    cuenta: datos.cuenta,
    perfil: datos.perfil,
    productos,
    carrito: body.carrito.filter((i) => productos.some((p) => p.id === i.productoId)),
    esperandoConfirmacion: body.esperandoConfirmacion,
    confirmacionPermitida: body.esperandoConfirmacion && body.carrito.length > 0,
    canal: body.canal,
    sugerencia: body.sugerencia.filter((i) => productos.some((p) => p.id === i.productoId)),
    abrirMenu: false,
  };
  const fr = frases(datos.perfil);

  let texto = "";
  let proveedor = "local";

  // Atajo determinista: un "sí / confirmo / perfecto" a un pedido pendiente se cierra
  // sin pasar por la IA (más rápido y sin riesgo de que el modelo lo malinterprete).
  const sinPedidoNuevo = detectarIntencion(body.mensaje, true) !== "pedido";
  if (ctx.sugerencia.length && sinPedidoNuevo && aceptaSugerencia(body.mensaje)) {
    // "sí, agrégalos": se agrega la recomendación sin pasar por la IA
    const r = agregar_sugerencia(ctx);
    texto = r.agregados.length ? fr.agregados : "";
    proveedor = proveedoresActivos()[0]?.id ?? "local";
  } else if (ctx.confirmacionPermitida && detectarIntencion(body.mensaje, true) === "confirmar") {
    await confirmar_pedido(ctx);
    proveedor = proveedoresActivos()[0]?.id ?? "local";
  } else {
    const ia = await conLLM(ctx, body);
    if (ia) {
      texto = ia.texto;
      proveedor = ia.proveedor;
    } else {
      texto = await responderLocal(ctx, body.mensaje, historialSinRepetir(body));
    }
  }

  if (ctx.factura) {
    const fuera = ctx.rechazadas?.length ? `${fr.fuera(ctx.rechazadas.map((r) => r.nombre.toLowerCase()).join(", "))} ` : "";
    texto = fuera + fr.total(formatoTotales(ctx.factura.totales));
  } else if (!texto) {
    texto = ctx.carrito.length ? fr.confirmar : fr.otraVez;
  }

  return {
    respuesta: texto,
    carrito: ctx.carrito,
    esperandoConfirmacion: ctx.esperandoConfirmacion && ctx.carrito.length > 0,
    factura: ctx.factura,
    rechazadas: ctx.rechazadas,
    sugerencia: ctx.factura ? [] : ctx.sugerencia,
    abrirMenu: ctx.abrirMenu,
    categoriaMenu: ctx.categoriaMenu,
    proveedor,
  };
}
