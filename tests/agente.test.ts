import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promptSistema, responder } from "@/lib/agente";
import { AsistenteBody } from "@/lib/esquemas";
import type { Contexto } from "@/lib/agente/herramientas";
import { PERFIL_NEUTRO } from "@/lib/ana/perfil";
import { CAFE, ESPECIAS, db, perfilCafe, perfilEspecias, producto, productosDeLaCuenta, sembrar, stock } from "./datos";

const cuerpo = (x: Partial<AsistenteBody>) => AsistenteBody.parse({ mensaje: "hola", ...x });
const especias = async () => ({ cuenta: ESPECIAS, perfil: perfilEspecias, productos: await productosDeLaCuenta(ESPECIAS) });
const cafe = async () => ({ cuenta: CAFE, perfil: perfilCafe, productos: await productosDeLaCuenta(CAFE) });
const GUION = "Hola, quiero pedir 120 gr de avena, 100 de dandy, 50 de paprika y otros 100 de maní salado";

beforeEach(async () => {
  await sembrar();
  vi.stubEnv("GROQ_API_KEY", "");
  vi.stubEnv("GEMINI_API_KEY", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("cada cuenta tiene su propio asistente", () => {
  it("se presenta con el nombre, el rol y la empresa de la cuenta", async () => {
    const a = await responder(cuerpo({ mensaje: "¿quién eres?" }), await cafe());
    const b = await responder(cuerpo({ mensaje: "¿quién eres?" }), await especias());
    expect(a.respuesta).toBe("Soy Luna, barista virtual de Café Aurora. ¿Qué te gustaría llevar?");
    expect(b.respuesta).toBe("Soy Sol, asistente de Especias del Valle. ¿Qué desea llevar?");
  });

  it("trata de tú o de usted según lo que eligió la empresa", async () => {
    const a = await responder(cuerpo({ mensaje: "dame 2 capuchinos" }), await cafe());
    const b = await responder(cuerpo({ mensaje: "dame 200 de pasas" }), await especias());
    expect(a.respuesta).toBe("Listo. ¿Te lo confirmo?");
    expect(b.respuesta).toBe("Listo. ¿Se lo confirmo?");
  });

  it("solo vende el catálogo de su cuenta", async () => {
    const a = await responder(cuerpo({ mensaje: "dame 100 de paprika" }), await cafe());
    const b = await responder(cuerpo({ mensaje: "dame dos capuchinos" }), await especias());
    expect(a.carrito).toEqual([]);
    expect(a.abrirMenu).toBe(true);
    expect(b.carrito).toEqual([]);
    expect(b.abrirMenu).toBe(true);
  });

  it("ignora en el carrito los productos de otra cuenta que mande el navegador", async () => {
    const capuchino = await producto(CAFE, "Capuchino");
    const r = await responder(cuerpo({ mensaje: "sí, confirmo", carrito: [{ productoId: capuchino.id, cantidad: 1000 }], esperandoConfirmacion: true }), await especias());
    expect(r.factura).toBeUndefined();
    expect(await db.pedido.count()).toBe(0);
  });

  it("una cuenta sin ficha ni inventario funciona con valores neutros", async () => {
    const vacia = { cuenta: "cuenta_nueva", perfil: PERFIL_NEUTRO, productos: [] };
    const r = await responder(cuerpo({ mensaje: "¿quién eres?" }), vacia);
    expect(r.respuesta).toBe("Soy ANA, asistente de este kiosko. ¿Qué te gustaría llevar?");
    const pedido = await responder(cuerpo({ mensaje: "dame 2 capuchinos" }), vacia);
    expect(pedido.carrito).toEqual([]);
  });
});

describe("asistente sin IA (intérprete local)", () => {
  it("recorre un pedido al peso de punta a punta", async () => {
    const r1 = await responder(cuerpo({ mensaje: GUION, canal: "voz" }), await especias());
    expect(r1.proveedor).toBe("local");
    // se piden 50 g de paprika: lo mínimo que se vende son 100 g y se lo dice
    expect(r1.respuesta).toBe("Puse 100 g de paprika, es lo mínimo. ¿Se lo confirmo?");
    expect(r1.carrito).toHaveLength(4);
    expect(r1.esperandoConfirmacion).toBe(true);

    const r2 = await responder(cuerpo({ mensaje: "Perfecto", carrito: r1.carrito, esperandoConfirmacion: true, canal: "voz" }), await especias());
    expect(r2.factura?.lineas).toHaveLength(4);
    // 120 g x 3.20 + 100 g x 9.50 + 100 g x 14.00 + 100 g x 7.80 = 0.38 + 0.95 + 1.40 + 0.78
    expect(r2.factura?.totales).toEqual([{ moneda: "USD", cents: 351 }]);
    expect(r2.respuesta).toBe("Listo, el total es $3.51. El comprobante sale en pantalla.");
    expect(r2.carrito).toEqual([]);
    expect(await stock(ESPECIAS, "Avena en hojuelas")).toBe(8000 - 120);
    expect(await stock(ESPECIAS, "Paprika")).toBe(2500 - 100);
  });

  it("recorre un pedido por unidades y pregunta lo que falta", async () => {
    const r1 = await responder(cuerpo({ mensaje: "dame dos capuchinos, un brownie y un café en grano" }), await cafe());
    // el café en grano se vende por kilo: "un" no dice cuánto
    expect(r1.carrito).toHaveLength(2);
    expect(r1.respuesta).toContain("¿Cuántos gramos de café en grano de la casa?");
    const historial = [{ rol: "cliente" as const, texto: "dame dos capuchinos, un brownie y un café en grano" }, { rol: "asistente" as const, texto: r1.respuesta }];
    const r2 = await responder(cuerpo({ mensaje: "doscientos cincuenta", carrito: r1.carrito, esperandoConfirmacion: true, historial }), await cafe());
    const grano = await producto(CAFE, "Café en grano de la casa");
    expect(r2.carrito).toContainEqual({ productoId: grano.id, cantidad: 250 });
    const r3 = await responder(cuerpo({ mensaje: "sí", carrito: r2.carrito, esperandoConfirmacion: true }), await cafe());
    // 2 x 3.50 + 2.80 + 0.25 kg x 18
    expect(r3.factura?.totales).toEqual([{ moneda: "USD", cents: 700 + 280 + 450 }]);
  });

  it("no confirma si todavía no pidió confirmación", async () => {
    const avena = await producto(ESPECIAS, "Avena en hojuelas");
    const r = await responder(cuerpo({ mensaje: "confirmo", carrito: [{ productoId: avena.id, cantidad: 100 }], esperandoConfirmacion: false }), await especias());
    expect(r.factura).toBeUndefined();
    expect(await db.pedido.count()).toBe(0);
  });

  it("explica la falta de existencias y ofrece alternativas", async () => {
    const r = await responder(cuerpo({ mensaje: "quiero 900 gramos de nuez moscada" }), await especias());
    expect(r.carrito).toEqual([]);
    expect(r.respuesta).toContain("solo quedan 600 g");
    const agotado = await responder(cuerpo({ mensaje: "dame 2 galletas de avena" }), await cafe());
    expect(agotado.respuesta).toContain("Galleta de avena se agotó");
  });

  it("avisa cuando el producto se vende de otra forma", async () => {
    const r = await responder(cuerpo({ mensaje: "dame 200 gramos de capuchino" }), await cafe());
    expect(r.carrito).toEqual([]);
    expect(r.respuesta).toContain("Capuchino se vende por ud.");
  });

  it("pregunta cuál cuando el nombre es ambiguo y abre el menú en esa categoría", async () => {
    const r = await responder(cuerpo({ mensaje: "100 de maní" }), await especias());
    expect(r.carrito).toEqual([]);
    expect(r.respuesta).toMatch(/Tengo varios/);
    expect(r.abrirMenu).toBe(true);
    expect(r.categoriaMenu).toBe("Maní y frutos secos");
  });

  it("quita, cambia, consulta el precio y cancela", async () => {
    const d = await especias();
    const avena = await producto(ESPECIAS, "Avena en hojuelas");
    const comino = await producto(ESPECIAS, "Comino molido");
    const carrito = [{ productoId: avena.id, cantidad: 200 }, { productoId: comino.id, cantidad: 100 }];
    const quitar = await responder(cuerpo({ mensaje: "quita el comino", carrito, esperandoConfirmacion: true }), d);
    expect(quitar.carrito).toEqual([{ productoId: avena.id, cantidad: 200 }]);
    const cambiar = await responder(cuerpo({ mensaje: "la avena que sean 500", carrito, esperandoConfirmacion: true }), d);
    expect(cambiar.carrito).toContainEqual({ productoId: avena.id, cantidad: 500 });
    const precio = await responder(cuerpo({ mensaje: "cuánto cuesta la canela" }), d);
    expect(precio.respuesta).toBe("Canela molida: cuesta $18.00 / kg. ¿Cuántos gramos de canela molida?");
    const cancelar = await responder(cuerpo({ mensaje: "cancela todo", carrito, esperandoConfirmacion: true }), d);
    expect(cancelar.carrito).toEqual([]);
    expect(cancelar.esperandoConfirmacion).toBe(false);
  });

  it("recomienda del catálogo de la cuenta y agrega al aceptar", async () => {
    const r = await responder(cuerpo({ mensaje: "¿tienes algo dulce?" }), await cafe());
    const brownie = await producto(CAFE, "Brownie de chocolate");
    expect(r.sugerencia).toEqual([{ productoId: brownie.id, cantidad: 1000 }]);
    expect(r.respuesta).toBe("Tengo brownie de chocolate. ¿Te lo agrego?");
    const si = await responder(cuerpo({ mensaje: "sí, agrégalo", sugerencia: r.sugerencia }), await cafe());
    expect(si.carrito).toEqual([{ productoId: brownie.id, cantidad: 1000 }]);
    expect(si.sugerencia).toEqual([]);
    expect(si.esperandoConfirmacion).toBe(true);
  });

  it("si no entiende, abre el menú", async () => {
    const r = await responder(cuerpo({ mensaje: "xyz zzz qqq" }), await especias());
    expect(r.abrirMenu).toBe(true);
    expect(r.respuesta).toMatch(/No le entendí/);
  });

  it("responde corto: se dice en voz alta", async () => {
    for (const mensaje of ["hola", "gracias", "cómo estás", "100 de pasas", "qué tienen", "cuánto llevo"]) {
      const r = await responder(cuerpo({ mensaje }), await especias());
      expect(r.respuesta.split(" ").length, r.respuesta).toBeLessThanOrEqual(22);
    }
  });
});

describe("asistente con IA (proveedor simulado)", () => {
  type Peticion = { messages: { role: string; content: string | null }[]; tools: unknown[] };
  const respuestaLLM = (message: Record<string, unknown>) => new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
  const llamada = (name: string, args: unknown) => ({ id: `c_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } });

  it("el modelo recibe la personalidad, la empresa y el catálogo de la cuenta, y nada de otra", async () => {
    const ctx = (d: Awaited<ReturnType<typeof cafe>>): Contexto => ({ ...d, carrito: [], esperandoConfirmacion: false, confirmacionPermitida: false, canal: "voz", sugerencia: [], abrirMenu: false });
    const pCafe = promptSistema(ctx(await cafe()));
    const pEspecias = promptSistema(ctx(await especias()));
    expect(pCafe).toContain("Eres Luna, Barista virtual y asistente de ventas del kiosko de autoservicio de Café Aurora");
    expect(pCafe).toContain("Trato: de tú. Tono: cercano.");
    expect(pCafe).toContain("lunes a sábado de 7 a. m. a 7 p. m.");
    expect(pCafe).toContain('Si saludas, usa: "¡Hola! Soy Luna, de Café Aurora. ¿Qué se te antoja hoy?"');
    expect(pCafe).toContain("Capuchino (por ud.");
    expect(pCafe).not.toContain("Paprika");
    expect(pCafe).not.toContain("Especias del Valle");
    expect(pEspecias).toContain("Eres Sol, asistente de ventas del kiosko de autoservicio de Especias del Valle");
    expect(pEspecias).toContain("Trato: de usted. Tono: profesional.");
    expect(pEspecias).toContain("Paprika (por kg");
    expect(pEspecias).not.toContain("Capuchino");
    expect(pEspecias).not.toContain("Luna");
  });

  it("usa las herramientas que pide el modelo y el servidor calcula cantidades y totales", async () => {
    vi.stubEnv("GROQ_API_KEY", "clave-de-prueba");
    const peticiones: Peticion[] = [];
    const respuestas = [
      respuestaLLM({ content: null, tool_calls: [llamada("agregar_al_carrito", { items: [{ producto: "capuchino", cantidad: 2 }, { producto: "cafe en grano", cantidad: 0.5, unidad: "kg" }] })] }),
      respuestaLLM({ content: "Listo. ¿Te lo confirmo?" }),
    ];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      peticiones.push(JSON.parse(String(init.body)));
      return respuestas.shift()!;
    }));
    const r = await responder(cuerpo({ mensaje: "dos capuchinos y medio kilo de café en grano", canal: "voz" }), await cafe());
    const capuchino = await producto(CAFE, "Capuchino");
    const grano = await producto(CAFE, "Café en grano de la casa");
    expect(r.proveedor).toBe("groq");
    expect(r.carrito).toEqual([{ productoId: capuchino.id, cantidad: 2000 }, { productoId: grano.id, cantidad: 500 }]);
    expect(r.respuesta).toBe("Listo. ¿Te lo confirmo?");
    expect(peticiones[0].messages[0].content).toContain("Eres Luna");
    const resultado = JSON.parse(String(peticiones[1].messages.at(-1)!.content));
    expect(resultado.carrito.total).toBe("$16.00");
  });

  it("el modelo no puede confirmar un pedido que el cliente no vio", async () => {
    vi.stubEnv("GROQ_API_KEY", "clave-de-prueba");
    const respuestas = [
      respuestaLLM({ content: null, tool_calls: [llamada("agregar_al_carrito", { items: [{ producto: "pasas", cantidad: 100, unidad: "g" }] }), llamada("confirmar_pedido", {})] }),
      respuestaLLM({ content: "Listo. ¿Se lo confirmo?" }),
    ];
    vi.stubGlobal("fetch", vi.fn(async () => respuestas.shift()!));
    const r = await responder(cuerpo({ mensaje: "100 de pasas" }), await especias());
    expect(r.factura).toBeUndefined();
    expect(await db.pedido.count()).toBe(0);
    expect(r.carrito).toHaveLength(1);
  });

  it("el modelo recomienda productos y quedan en pantalla hasta que el cliente acepta", async () => {
    vi.stubEnv("GROQ_API_KEY", "clave-de-prueba");
    const respuestas = [
      respuestaLLM({ content: null, tool_calls: [llamada("sugerir_productos", { motivo: "hallacas", items: [{ producto: "onoto", cantidad: 50, unidad: "g" }, { producto: "pasas", cantidad: 150, unidad: "g" }, { producto: "aceitunas" }] })] }),
      respuestaLLM({ content: "Para las hallacas le recomiendo onoto y pasas. ¿Se los agrego?" }),
    ];
    vi.stubGlobal("fetch", vi.fn(async () => respuestas.shift()!));
    const r = await responder(cuerpo({ mensaje: "voy a hacer hallacas" }), await especias());
    const onoto = await producto(ESPECIAS, "Onoto");
    const pasas = await producto(ESPECIAS, "Pasas");
    // lo mínimo que se vende son 100 g; lo que no está en el catálogo no entra
    expect(r.sugerencia).toEqual([{ productoId: onoto.id, cantidad: 100 }, { productoId: pasas.id, cantidad: 150 }]);
    expect(r.carrito).toEqual([]);
  });

  it("si la IA falla, responde el intérprete local", async () => {
    vi.stubEnv("GROQ_API_KEY", "clave-de-prueba");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("caído", { status: 503 })));
    const r = await responder(cuerpo({ mensaje: "dame 100 de pasas" }), await especias());
    expect(r.proveedor).toBe("local");
    expect(r.carrito).toHaveLength(1);
  });
});
