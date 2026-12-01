import { describe, expect, it } from "vitest";
import { cantidadSuelta, detectarIntencion, interpretarPedido } from "@/lib/interpretar";
import { buscarProducto } from "@/lib/buscar";
import { cuentasDeEjemplo } from "../scripts/ana-simulada.mjs";

const ejemplo = cuentasDeEjemplo();
const especias = ejemplo["especias@demo.test"].inventario!.map((p, i) => ({ id: i + 1, nombre: String(p.item) }));
const cafe = ejemplo["cafe@demo.test"].inventario!.map((p, i) => ({ id: i + 1, nombre: String(p.item) }));
const enEspecias = (q: string) => {
  const r = buscarProducto(q, especias);
  return r.tipo === "exacto" ? r.producto.nombre : r.tipo;
};
const enCafe = (q: string) => {
  const r = buscarProducto(q, cafe);
  return r.tipo === "exacto" ? r.producto.nombre : r.tipo;
};

describe("interpretar pedidos (sin conocer ningún catálogo)", () => {
  it("separa cantidades y productos de una frase larga", () => {
    expect(interpretarPedido("Hola, quiero pedir 120 gr de avena, 100 de dandy, 50 de paprika y otros 100 de maní salado")).toEqual([
      { texto: "avena", valor: 120, unidad: "g" },
      { texto: "dandy", valor: 100, unidad: null },
      { texto: "paprika", valor: 50, unidad: null },
      { texto: "mani salado", valor: 100, unidad: null },
    ]);
  });

  it("entiende kilos, medio kilo, cuarto y números en palabras", () => {
    expect(interpretarPedido("un kilo de avena y medio kilo de comino")).toEqual([
      { texto: "avena", valor: 1, unidad: "kg" },
      { texto: "comino", valor: 0.5, unidad: "kg" },
    ]);
    expect(interpretarPedido("un cuarto de almendras")).toEqual([{ texto: "almendras", valor: 0.25, unidad: "kg" }]);
    expect(interpretarPedido("kilo y medio de avena")).toEqual([{ texto: "avena", valor: 1.5, unidad: "kg" }]);
    expect(interpretarPedido("doscientos cincuenta gramos de pasas")).toEqual([{ texto: "pasas", valor: 250, unidad: "g" }]);
    expect(interpretarPedido("1,5 kilos de avena")).toEqual([{ texto: "avena", valor: 1.5, unidad: "kg" }]);
    expect(interpretarPedido("250gr de linaza")).toEqual([{ texto: "linaza", valor: 250, unidad: "g" }]);
  });

  it("entiende pedidos por unidades", () => {
    expect(interpretarPedido("dame dos capuchinos y tres croissants")).toEqual([
      { texto: "capuchinos", valor: 2, unidad: null },
      { texto: "croissants", valor: 3, unidad: null },
    ]);
    expect(interpretarPedido("una docena de galletas")).toEqual([{ texto: "galletas", valor: 12, unidad: "u" }]);
    expect(interpretarPedido("media docena de galletas")).toEqual([{ texto: "galletas", valor: 6, unidad: "u" }]);
    expect(interpretarPedido("2 unidades de brownie")).toEqual([{ texto: "brownie", valor: 2, unidad: "u" }]);
    expect(interpretarPedido("medio litro de jugo")).toEqual([{ texto: "jugo", valor: 0.5, unidad: "l" }]);
  });

  it("marca las cantidades que salen de un artículo o de 'un poquito'", () => {
    expect(interpretarPedido("dame un café y una torta")).toEqual([
      { texto: "cafe", valor: 1, unidad: null, articulo: true },
      { texto: "torta", valor: 1, unidad: null, articulo: true },
    ]);
    expect(interpretarPedido("un poquito de canela")).toEqual([{ texto: "canela", valor: 0, unidad: null, minimo: true }]);
  });

  it("lee una cantidad dicha sin producto", () => {
    expect(cantidadSuelta("agrégale 1 kg más")).toEqual({ valor: 1, unidad: "kg" });
    expect(cantidadSuelta("que sean 300")).toEqual({ valor: 300, unidad: null });
    expect(cantidadSuelta("kilo")).toEqual({ valor: 1, unidad: "kg" });
    expect(cantidadSuelta("hola")).toBeNull();
  });
});

describe("intención del cliente", () => {
  it("distingue pedir, confirmar, cancelar, quitar, precio y carrito", () => {
    expect(detectarIntencion("dame 100 de pasas", false)).toBe("pedido");
    expect(detectarIntencion("perfecto", true)).toBe("confirmar");
    expect(detectarIntencion("perfecto", false)).not.toBe("confirmar");
    expect(detectarIntencion("cancela todo", true)).toBe("cancelar");
    expect(detectarIntencion("quita el comino", true)).toBe("quitar");
    expect(detectarIntencion("cuánto cuesta la canela", false)).toBe("precio");
    expect(detectarIntencion("cuánto llevo", true)).toBe("carrito");
    expect(detectarIntencion("hola buenas", false)).toBe("saludo");
  });

  it("un artículo solo no convierte una frase en pedido", () => {
    expect(detectarIntencion("dame un momento", false)).toBe("otro");
    expect(detectarIntencion("eres una máquina", false)).toBe("otro");
  });
});

describe("búsqueda en el catálogo de cada cuenta", () => {
  it("tolera errores de escritura, de pronunciación y del micrófono", () => {
    expect(enEspecias("paprica")).toBe("Paprika");
    expect(enEspecias("papika")).toBe("Paprika");
    expect(enEspecias("oégano")).toBe("Orégano");
    expect(enEspecias("meley")).toBe("Merey");
    expect(enEspecias("pimienta nega")).toBe("Pimienta negra");
    expect(enEspecias("many salado")).toBe("Maní salado");
    expect(enEspecias("dandy")).toBe("Maní Dandy");
    expect(enEspecias("canela")).toBe("Canela molida");
  });

  it("pide aclarar cuando hay varias opciones y no inventa productos", () => {
    expect(enEspecias("maní")).toBe("ambiguo");
    expect(enEspecias("pizza")).toBe("ninguno");
  });

  it("cada cuenta solo encuentra lo suyo", () => {
    expect(enCafe("capuchinos")).toBe("Capuchino");
    expect(enCafe("un brownie")).toBe("Brownie de chocolate");
    expect(enCafe("café en grano")).toBe("Café en grano de la casa");
    expect(enCafe("paprika")).toBe("ninguno");
    expect(enEspecias("capuchino")).toBe("ninguno");
  });
});
