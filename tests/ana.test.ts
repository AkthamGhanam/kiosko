// Conexión con ANA de punta a punta, contra la ANA simulada (scripts/ana-simulada.mjs): sesión con
// Firebase, datos de cada cuenta desde el servidor de ANA y descuento de lo vendido en su inventario.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { iniciarSimulador } from "../scripts/ana-simulada.mjs";
import { ANA, FIREBASE, renovarToken } from "@/lib/ana/config";
import { claveDeLaCuenta, verificarToken, type Sesion } from "@/lib/ana/sesion";
import { ErrorAna, traerInventario } from "@/lib/ana/cliente";
import { descontarEnAna, olvidarCopias, sincronizar } from "@/lib/ana/sincronizar";
import { confirmarPedido, listarProductos } from "@/lib/pedidos";
import { db, producto, stock, vaciar } from "./datos";

let sim: Awaited<ReturnType<typeof iniciarSimulador>>;

beforeAll(async () => {
  sim = await iniciarSimulador({ puerto: 5199, silencio: true });
});
afterAll(() => sim.cerrar());
beforeEach(async () => {
  await vaciar();
  olvidarCopias();
  sim.estado.apagado = false;
});

/** Inicia sesión como lo hace el kiosko y devuelve la sesión ya verificada. */
async function entrar(correo: string, clave = "demo1234"): Promise<Sesion & { renovar: string }> {
  const res = await fetch(`${FIREBASE.urlLogin}?key=x`, { method: "POST", body: JSON.stringify({ email: correo, password: clave, returnSecureToken: true }) });
  const j = (await res.json()) as { idToken: string; refreshToken: string };
  const datos = await verificarToken(j.idToken);
  if (!datos) throw new Error("token inválido");
  return { cuenta: claveDeLaCuenta(datos), uid: String(datos.sub), correo, token: j.idToken, renovar: j.refreshToken };
}

const stockEnAna = (correo: string, nombre: string) => sim.cuentas[correo].inventario!.find((p) => p.item === nombre)!.stock;

describe("sesión", () => {
  it("usa la configuración del simulador en las pruebas", () => {
    expect(ANA.api).toBe(sim.url);
  });

  it("verifica el token y saca de él la cuenta, igual que ANA-AI", async () => {
    const s = await entrar("cafe@demo.test");
    expect(s.cuenta).toBe("cuenta_cafe01");
    expect(s.correo).toBe("cafe@demo.test");
  });

  it("usa el claim 'empresa' cuando varias cuentas comparten una empresa", async () => {
    sim.cuentas["nueva@demo.test"].empresa = "empresa_compartida";
    const s = await entrar("nueva@demo.test");
    expect(s.cuenta).toBe("empresa_compartida");
    delete sim.cuentas["nueva@demo.test"].empresa;
  });

  it("rechaza tokens alterados, de otra cuenta inventada o que no son tokens", async () => {
    const s = await entrar("cafe@demo.test");
    const [c, d, f] = s.token.split(".");
    const otros = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(d, "base64url").toString()), sub: "esp02", email: "especias@demo.test" })).toString("base64url");
    expect(await verificarToken(`${c}.${otros}.${f}`)).toBeNull(); // datos cambiados: la firma ya no coincide
    expect(await verificarToken(`${c}.${d}.${f.slice(0, -4)}AAAA`)).toBeNull();
    expect(await verificarToken("no.es.token")).toBeNull();
    expect(await verificarToken("")).toBeNull();
    // sin firma ("alg": "none")
    const sinFirma = `${Buffer.from(JSON.stringify({ alg: "none", kid: "x" })).toString("base64url")}.${d}.`;
    expect(await verificarToken(sinFirma)).toBeNull();
  });

  it("renueva el token y distingue una cuenta rechazada de una falla de red", async () => {
    const s = await entrar("cafe@demo.test");
    const r = await renovarToken(s.renovar);
    expect(typeof r === "object" && (await verificarToken(r.token))?.sub).toBe("cafe01");
    expect(await renovarToken("inventado")).toBe("rechazada");
    sim.cuentas["cafe@demo.test"].desactivada = true;
    expect(await renovarToken(s.renovar)).toBe("rechazada");
    delete sim.cuentas["cafe@demo.test"].desactivada;
    sim.estado.apagado = true;
    expect(await renovarToken(s.renovar)).toBe("sin_conexion");
  });
});

describe("datos de la cuenta desde ANA", () => {
  it("trae el perfil del asistente y el catálogo de la cuenta que inició sesión", async () => {
    const s = await entrar("cafe@demo.test");
    const estado = await sincronizar(s);
    expect(estado.conectado).toBe(true);
    expect(estado.perfil).toMatchObject({ asistente: "Luna", empresa: "Café Aurora", trato: "tu", idioma: "es", rol: "Barista virtual", canales: { instagram: "@cafeaurora" } });
    expect(estado.perfil.saludo).toBe("¡Hola! Soy Luna, de Café Aurora. ¿Qué se te antoja hoy?");
    const productos = await listarProductos(s.cuenta);
    expect(productos).toHaveLength(9);
    expect(productos.find((p) => p.nombre === "Capuchino")).toMatchObject({ precioCents: 350, stockMil: null, unidad: "unidad", moneda: "USD" });
    expect(productos.find((p) => p.nombre === "Café en grano de la casa")).toMatchObject({ precioCents: 1800, stockMil: 12500, unidad: "kg" });
  });

  it("cada cuenta ve solo lo suyo, aunque usen el mismo kiosko una después de otra", async () => {
    const cafe = await entrar("cafe@demo.test");
    const especias = await entrar("especias@demo.test");
    const [a, b] = [await sincronizar(cafe), await sincronizar(especias)];
    expect(a.perfil.empresa).toBe("Café Aurora");
    expect(b.perfil).toMatchObject({ asistente: "Sol", empresa: "Especias del Valle", trato: "usted" });
    const deCafe = (await listarProductos(cafe.cuenta)).map((p) => p.nombre);
    const deEspecias = (await listarProductos(especias.cuenta)).map((p) => p.nombre);
    expect(deCafe).toContain("Capuchino");
    expect(deCafe).not.toContain("Paprika");
    expect(deEspecias).toContain("Paprika");
    expect(deEspecias).not.toContain("Capuchino");
    expect(deEspecias).not.toContain("Miel de abejas"); // sin precio numérico: no se vende en el kiosko
  });

  it("ANA no entrega los datos de otra cuenta aunque se pidan con una sesión válida", async () => {
    const cafe = await entrar("cafe@demo.test");
    await expect(traerInventario({ ...cafe, cuenta: "cuenta_esp02" })).rejects.toBeInstanceOf(ErrorAna);
  });

  it("una cuenta nueva, sin ficha ni inventario, entra con valores neutros", async () => {
    const s = await entrar("nueva@demo.test");
    const estado = await sincronizar(s);
    expect(estado).toMatchObject({ conectado: true, sinInventario: true });
    expect(estado.perfil).toMatchObject({ asistente: "ANA", empresa: "" });
    expect(await listarProductos(s.cuenta)).toEqual([]);
  });

  it("lo que la empresa cambia en ANA llega al kiosko en la siguiente sincronización", async () => {
    const s = await entrar("cafe@demo.test");
    await sincronizar(s);
    const c = sim.cuentas["cafe@demo.test"];
    c.ficha!.name = "Nova";
    c.inventario!.find((p) => p.item === "Capuchino")!.price = 4.1;
    c.inventario = c.inventario!.filter((p) => p.item !== "Té chai");
    c.inventario.push({ id: 50, item: "Affogato", category: "Café", price: 4.5, coin: "USD", stock: 8, unit: "unidad" });
    expect((await sincronizar(s)).perfil.asistente).toBe("Luna"); // todavía vale la copia reciente
    const estado = await sincronizar(s, { forzar: true });
    expect(estado.perfil.asistente).toBe("Nova");
    const productos = await listarProductos(s.cuenta);
    expect(productos.find((p) => p.nombre === "Capuchino")!.precioCents).toBe(410);
    expect(productos.map((p) => p.nombre)).toContain("Affogato");
    expect(productos.map((p) => p.nombre)).not.toContain("Té chai");
  });

  it("si ANA no responde, el kiosko sigue con la última copia", async () => {
    const s = await entrar("especias@demo.test");
    await sincronizar(s);
    sim.estado.apagado = true;
    const estado = await sincronizar(s, { forzar: true });
    expect(estado.conectado).toBe(false);
    expect(estado.perfil.empresa).toBe("Especias del Valle");
    expect((await listarProductos(s.cuenta)).length).toBe(21);
  });
});

describe("existencias entre el kiosko y ANA", () => {
  it("descuenta lo vendido en el inventario de ANA sin tocar nada más", async () => {
    const s = await entrar("especias@demo.test");
    await sincronizar(s);
    const antes = JSON.parse(JSON.stringify(sim.cuentas["especias@demo.test"].inventario));
    const paprika = await producto(s.cuenta, "Paprika");
    const bolsa = await producto(s.cuenta, "Bolsa reutilizable");
    const r = await confirmarPedido(s.cuenta, [{ productoId: paprika.id, cantidad: 250 }, { productoId: bolsa.id, cantidad: 2000 }], "voz");
    expect(r.ok).toBe(true);
    expect(await descontarEnAna(s)).toBe(2);
    expect(stockEnAna("especias@demo.test", "Paprika")).toBe(2.25);
    expect(stockEnAna("especias@demo.test", "Bolsa reutilizable")).toBe(38);
    // el resto del inventario queda idéntico (nombres, precios, descripciones, lo que no se vendió)
    const despues = sim.cuentas["especias@demo.test"].inventario!;
    expect(despues.map((p) => ({ ...p, stock: 0 }))).toEqual(antes.map((p: Record<string, unknown>) => ({ ...p, stock: 0 })));
    expect(despues.find((p) => p.item === "Miel de abejas")!.price).toBe("A consultar");
    // ya no queda nada pendiente y volver a sincronizar no descuenta dos veces
    expect((await producto(s.cuenta, "Paprika")).pendienteMil).toBe(0);
    await sincronizar(s, { forzar: true });
    expect(await stock(s.cuenta, "Paprika")).toBe(2250);
    expect(await descontarEnAna(s)).toBe(0);
    expect(stockEnAna("especias@demo.test", "Paprika")).toBe(2.25);
  });

  it("si ANA no responde, lo vendido queda pendiente y el kiosko no vende de más", async () => {
    const s = await entrar("especias@demo.test");
    await sincronizar(s);
    const moscada = await producto(s.cuenta, "Nuez moscada"); // 0,6 kg en ANA
    sim.estado.apagado = true;
    await confirmarPedido(s.cuenta, [{ productoId: moscada.id, cantidad: 400 }], "tactil");
    expect(await descontarEnAna(s)).toBe(0);
    expect((await producto(s.cuenta, "Nuez moscada")).pendienteMil).toBe(400);
    // ANA vuelve y todavía dice 0,6 kg: el kiosko sigue ofreciendo solo lo que queda de verdad
    sim.estado.apagado = false;
    await sincronizar(s, { forzar: true });
    expect(await stock(s.cuenta, "Nuez moscada")).toBe(200);
    const otro = await confirmarPedido(s.cuenta, [{ productoId: moscada.id, cantidad: 400 }], "tactil");
    expect(otro.ok).toBe(false);
    // y al reintentar se descuenta en ANA
    expect(await descontarEnAna(s)).toBe(1);
    expect(stockEnAna("especias@demo.test", "Nuez moscada")).toBe(0.2);
  });

  it("una reposición hecha en ANA llega al kiosko", async () => {
    const s = await entrar("cafe@demo.test");
    await sincronizar(s);
    expect(await stock(s.cuenta, "Galleta de avena")).toBe(0);
    sim.cuentas["cafe@demo.test"].inventario!.find((p) => p.item === "Galleta de avena")!.stock = 24;
    await sincronizar(s, { forzar: true });
    expect(await stock(s.cuenta, "Galleta de avena")).toBe(24000);
  });

  it("lo que no lleva existencias en ANA no se descuenta ni queda pendiente", async () => {
    const s = await entrar("cafe@demo.test");
    await sincronizar(s);
    const capuchino = await producto(s.cuenta, "Capuchino");
    await confirmarPedido(s.cuenta, [{ productoId: capuchino.id, cantidad: 3000 }], "voz");
    const pedidos = sim.registro.filter((x) => x.startsWith("PUT")).length;
    expect(await descontarEnAna(s)).toBe(0);
    expect(sim.registro.filter((x) => x.startsWith("PUT")).length).toBe(pedidos); // no se reescribe el inventario
    expect(stockEnAna("cafe@demo.test", "Capuchino")).toBe("");
    expect(await db.pedido.count({ where: { cuenta: s.cuenta } })).toBe(1);
  });
});
