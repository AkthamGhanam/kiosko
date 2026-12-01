import { beforeEach, describe, expect, it } from "vitest";
import { confirmarPedido, cotizar, listarProductos, unificar } from "@/lib/pedidos";
import { obtenerResumen } from "@/lib/admin";
import { CAFE, ESPECIAS, db, producto, sembrar, stock } from "./datos";

beforeEach(sembrar);

describe("cotizar", () => {
  it("une líneas repetidas del mismo producto", () => {
    expect(unificar([{ productoId: 1, cantidad: 100 }, { productoId: 2, cantidad: 50 }, { productoId: 1, cantidad: 20 }])).toEqual([
      { productoId: 1, cantidad: 120 },
      { productoId: 2, cantidad: 50 },
    ]);
  });

  it("cotiza con los precios de la base e ignora lo que no es de la cuenta", async () => {
    const avena = await producto(ESPECIAS, "Avena en hojuelas");
    const capuchino = await producto(CAFE, "Capuchino");
    const c = await cotizar(ESPECIAS, [{ productoId: avena.id, cantidad: 120 }, { productoId: capuchino.id, cantidad: 1000 }, { productoId: 999999, cantidad: 100 }], db);
    expect(c.lineas).toHaveLength(1);
    expect(c.lineas[0]).toMatchObject({ nombre: "Avena en hojuelas", subtotalCents: 38, unidad: "kg", moneda: "USD" });
    expect(c.totales).toEqual([{ moneda: "USD", cents: 38 }]);
    expect(c.desconocidos.sort()).toEqual([capuchino.id, 999999].sort());
  });

  it("no ofrece lo que el inventario tiene sin precio", async () => {
    const nombres = (await listarProductos(ESPECIAS, db)).map((p) => p.nombre);
    expect(nombres).toContain("Paprika");
    expect(nombres).not.toContain("Miel de abejas");
  });
});

describe("confirmar pedido", () => {
  it("descuenta las existencias exactas y deja lo vendido pendiente de descontar en ANA", async () => {
    const avena = await producto(ESPECIAS, "Avena en hojuelas");
    const dandy = await producto(ESPECIAS, "Maní Dandy");
    const r = await confirmarPedido(ESPECIAS, [{ productoId: avena.id, cantidad: 120 }, { productoId: dandy.id, cantidad: 100 }], "voz", db);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.factura.numero).toBe("A-0001");
    expect(r.factura.totales).toEqual([{ moneda: "USD", cents: 38 + 95 }]);
    expect(r.factura.lineas[0]).toMatchObject({ nombre: "Avena en hojuelas", cantidad: 120, unidad: "kg", precioCents: 320, subtotalCents: 38 });
    expect(await stock(ESPECIAS, "Avena en hojuelas")).toBe(8000 - 120);
    expect(await stock(ESPECIAS, "Maní Dandy")).toBe(5000 - 100);
    expect((await producto(ESPECIAS, "Avena en hojuelas")).pendienteMil).toBe(120);
  });

  it("vende por unidades y también lo que no lleva existencias", async () => {
    const capuchino = await producto(CAFE, "Capuchino"); // sin control de existencias
    const brownie = await producto(CAFE, "Brownie de chocolate"); // quedan 6
    const r = await confirmarPedido(CAFE, [{ productoId: capuchino.id, cantidad: 2000 }, { productoId: brownie.id, cantidad: 1000 }], "tactil", db);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.factura.totales).toEqual([{ moneda: "USD", cents: 700 + 280 }]);
    expect(await stock(CAFE, "Capuchino")).toBeNull();
    expect(await stock(CAFE, "Brownie de chocolate")).toBe(5000);
    expect((await producto(CAFE, "Capuchino")).pendienteMil).toBe(0);
  });

  it("una cuenta no puede vender productos de otra", async () => {
    const capuchino = await producto(CAFE, "Capuchino");
    const brownie = await producto(CAFE, "Brownie de chocolate");
    const r = await confirmarPedido(ESPECIAS, [{ productoId: capuchino.id, cantidad: 1000 }, { productoId: brownie.id, cantidad: 1000 }], "tactil", db);
    expect(r.ok).toBe(false);
    expect(r.rechazadas.map((x) => x.motivo)).toEqual(["no_existe", "no_existe"]);
    expect(await stock(CAFE, "Brownie de chocolate")).toBe(6000);
    expect(await db.pedido.count()).toBe(0);
  });

  it("rechaza la línea sin existencias y confirma el resto", async () => {
    const moscada = await producto(ESPECIAS, "Nuez moscada"); // 600 g
    const avena = await producto(ESPECIAS, "Avena en hojuelas");
    const r = await confirmarPedido(ESPECIAS, [{ productoId: moscada.id, cantidad: 900 }, { productoId: avena.id, cantidad: 200 }], "tactil", db);
    expect(r.ok).toBe(true);
    expect(r.rechazadas).toEqual([{ productoId: moscada.id, nombre: "Nuez moscada", unidad: "kg", pedidos: 900, disponibles: 600, motivo: "stock" }]);
    expect(await stock(ESPECIAS, "Nuez moscada")).toBe(600);
    expect(await stock(ESPECIAS, "Avena en hojuelas")).toBe(7800);
  });

  it("rechaza cantidades que no se pueden vender (menos del mínimo, media unidad)", async () => {
    const avena = await producto(ESPECIAS, "Avena en hojuelas");
    const brownie = await producto(CAFE, "Brownie de chocolate");
    const poco = await confirmarPedido(ESPECIAS, [{ productoId: avena.id, cantidad: 20 }], "tactil", db);
    expect(poco.ok).toBe(false);
    expect(poco.rechazadas[0].motivo).toBe("cantidad");
    const media = await confirmarPedido(CAFE, [{ productoId: brownie.id, cantidad: 500 }], "tactil", db);
    expect(media.ok).toBe(false);
    expect(await stock(CAFE, "Brownie de chocolate")).toBe(6000);
  });

  it("dos kioskos de la misma cuenta a la vez nunca dejan las existencias en negativo", async () => {
    const moscada = await producto(ESPECIAS, "Nuez moscada"); // 600 g: solo alcanza para uno
    const pedir = () => confirmarPedido(ESPECIAS, [{ productoId: moscada.id, cantidad: 400 }], "tactil", db);
    const resultados = await Promise.all([pedir(), pedir(), pedir()]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(await stock(ESPECIAS, "Nuez moscada")).toBe(200);
  });

  it("cada cuenta lleva su propia numeración de órdenes", async () => {
    const avena = await producto(ESPECIAS, "Avena en hojuelas");
    const capuchino = await producto(CAFE, "Capuchino");
    const numeros: string[] = [];
    for (const [cuenta, id, cantidad] of [[ESPECIAS, avena.id, 100], [CAFE, capuchino.id, 1000], [ESPECIAS, avena.id, 100], [CAFE, capuchino.id, 1000]] as const) {
      const r = await confirmarPedido(cuenta, [{ productoId: id, cantidad }], "tactil", db);
      if (r.ok) numeros.push(`${cuenta}:${r.factura.numero}`);
    }
    expect(numeros).toEqual([`${ESPECIAS}:A-0001`, `${CAFE}:A-0001`, `${ESPECIAS}:A-0002`, `${CAFE}:A-0002`]);
  });
});

describe("panel de la cuenta", () => {
  it("muestra solo los pedidos, las ventas y el catálogo de esa cuenta", async () => {
    const avena = await producto(ESPECIAS, "Avena en hojuelas");
    const capuchino = await producto(CAFE, "Capuchino");
    await confirmarPedido(ESPECIAS, [{ productoId: avena.id, cantidad: 1000 }], "voz", db);
    await confirmarPedido(CAFE, [{ productoId: capuchino.id, cantidad: 2000 }], "tactil", db);
    const especias = await obtenerResumen(ESPECIAS);
    const cafe = await obtenerResumen(CAFE);
    expect(especias.pedidos).toHaveLength(1);
    expect(especias.hoy).toEqual({ pedidos: 1, ventas: [{ moneda: "USD", cents: 320 }] });
    expect(especias.pedidos[0].items).toEqual([{ nombre: "Avena en hojuelas", unidad: "kg", cantidad: 1000 }]);
    expect(especias.productos.some((p) => p.nombre === "Capuchino")).toBe(false);
    expect(especias.sinDescontar).toBe(1);
    expect(cafe.hoy).toEqual({ pedidos: 1, ventas: [{ moneda: "USD", cents: 700 }] });
    expect(cafe.productos.some((p) => p.nombre === "Paprika")).toBe(false);
    expect(cafe.sinDescontar).toBe(0);
  });
});
