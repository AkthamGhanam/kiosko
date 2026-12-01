import { describe, expect, it } from "vitest";
import { ajustarCantidad, cantidadValida, claseDe, convertir, formatoCantidad, unidadCorta } from "@/lib/unidades";
import { formatoDinero, formatoTotales, subtotalCents, totales } from "@/lib/dinero";
import { textoParaVoz } from "@/lib/vozTexto";
import { aNumero, productosDe } from "@/lib/ana/cliente";

describe("unidades de venta", () => {
  it("reconoce cómo vende cada empresa", () => {
    expect(claseDe("kg")).toBe("kg");
    expect(claseDe("Kilos")).toBe("kg");
    expect(claseDe("gr")).toBe("g");
    expect(claseDe("Litro")).toBe("l");
    expect(claseDe("unidad")).toBe("pieza");
    expect(claseDe("caja")).toBe("pieza");
    expect(claseDe("")).toBe("pieza");
  });

  it("convierte lo que dijo el cliente a la unidad del producto", () => {
    // al peso: gramos, kilos y un número solo
    expect(convertir("kg", 200, "g")).toEqual({ ok: true, mil: 200 });
    expect(convertir("kg", 0.5, "kg")).toEqual({ ok: true, mil: 500 });
    expect(convertir("kg", 100, null)).toEqual({ ok: true, mil: 100 }); // "100 de maní" son gramos
    expect(convertir("kg", 2, null)).toEqual({ ok: true, mil: 2000 }); // "2 de arroz" son kilos
    expect(convertir("g", 250, null)).toEqual({ ok: true, mil: 250_000 });
    expect(convertir("litro", 500, "ml")).toEqual({ ok: true, mil: 500 });
    // por unidades
    expect(convertir("unidad", 2, null)).toEqual({ ok: true, mil: 2000 });
    expect(convertir("caja", 12, "u")).toEqual({ ok: true, mil: 12_000 });
    expect(convertir("unidad", 1, null, true)).toEqual({ ok: true, mil: 1000 }); // "un café"
  });

  it("avisa cuando falta la cantidad o la unidad no corresponde", () => {
    expect(convertir("kg", 1, null, true)).toEqual({ ok: false, motivo: "falta_cantidad" }); // "una canela"
    expect(convertir("unidad", 200, "g")).toEqual({ ok: false, motivo: "otra_unidad" });
    expect(convertir("kg", 2, "l")).toEqual({ ok: false, motivo: "otra_unidad" });
  });

  it("ajusta al mínimo y a unidades enteras", () => {
    expect(ajustarCantidad(50, "kg")).toEqual({ mil: 100, subioAlMinimo: true });
    expect(ajustarCantidad(250, "kg")).toEqual({ mil: 250, subioAlMinimo: false });
    expect(ajustarCantidad(1500, "unidad")).toEqual({ mil: 2000, subioAlMinimo: false });
    expect(cantidadValida(1500, "unidad")).toBe(false);
    expect(cantidadValida(2000, "unidad")).toBe(true);
    expect(cantidadValida(50, "kg")).toBe(false);
  });

  it("muestra las cantidades como se dicen", () => {
    expect(formatoCantidad(250, "kg")).toBe("250 g");
    expect(formatoCantidad(1500, "kg")).toBe("1,5 kg");
    expect(formatoCantidad(1000, "unidad")).toBe("1 ud.");
    expect(formatoCantidad(3000, "unidad")).toBe("3 uds.");
    expect(formatoCantidad(2000, "caja")).toBe("2 cajas");
    expect(formatoCantidad(1000, "caja")).toBe("1 caja");
    expect(formatoCantidad(500, "litro")).toBe("500 ml");
    expect(unidadCorta("Unidad")).toBe("ud.");
    expect(unidadCorta("Botella")).toBe("botella");
  });
});

describe("dinero en la moneda de cada empresa", () => {
  it("cobra proporcional a la cantidad", () => {
    expect(subtotalCents(1000, 950)).toBe(950);
    expect(subtotalCents(100, 950)).toBe(95);
    expect(subtotalCents(120, 320)).toBe(38); // 38.4 -> 38
    expect(subtotalCents(125, 1250)).toBe(156); // 156.25 -> 156
    expect(subtotalCents(3000, 350)).toBe(1050); // 3 unidades
  });

  it("rechaza cantidades o precios inválidos", () => {
    expect(() => subtotalCents(0, 100)).toThrow();
    expect(() => subtotalCents(1.5, 100)).toThrow();
    expect(() => subtotalCents(10, -1)).toThrow();
  });

  it("no asume ninguna moneda", () => {
    expect(formatoDinero(435, "USD")).toBe("$4.35");
    expect(formatoDinero(1200000, "COP")).toBe("12.000 COP");
    expect(formatoDinero(12050, "Bs")).toBe("120,50 Bs");
    expect(formatoDinero(435, "")).toBe("4,35");
  });

  it("no suma monedas distintas", () => {
    const ts = totales([
      { moneda: "USD", subtotalCents: 200 },
      { moneda: "Bs", subtotalCents: 5000 },
      { moneda: "USD", subtotalCents: 150 },
    ]);
    expect(ts).toEqual([{ moneda: "USD", cents: 350 }, { moneda: "Bs", cents: 5000 }]);
    expect(formatoTotales(ts)).toBe("$3.50 + 50 Bs");
  });

  it("lee el dinero y las cantidades en voz alta", () => {
    expect(textoParaVoz("El total es $4.35.")).toBe("El total es 4 dólares con 35 centavos.");
    expect(textoParaVoz("Son 12.000 COP.")).toBe("Son 12.000 pesos.");
    expect(textoParaVoz("Puse 250 g de canela y 2 uds. de pan")).toBe("Puse 250 gramos de canela y 2 unidades de pan");
    // en otro idioma no se traduce nada
    expect(textoParaVoz("The total is $4.35.", "en")).toBe("The total is $4.35.");
  });
});

describe("lectura del inventario de ANA", () => {
  it("lee números escritos de varias formas, como el panel", () => {
    expect(aNumero(12.5)).toBe(12.5);
    expect(aNumero("12,5")).toBe(12.5);
    expect(aNumero("$ 1.234,50")).toBe(1234.5);
    expect(aNumero("12.000")).toBe(12000);
    expect(aNumero("A consultar")).toBeNull();
    expect(aNumero("")).toBeNull();
  });

  it("normaliza los productos y marca lo que no se puede vender o no lleva existencias", () => {
    const ps = productosDe({
      companies: [
        {
          inventory: [
            { id: 1, item: "Café", category: "Bebidas", price: 2.2, coin: "USD", stock: "", unit: "unidad" },
            { id: "P-10", item: "Arroz", price: "4.500", coin: "COP", stock: 12.5, unit: "kg", description: "Blanco" },
            { id: 3, item: "Miel", price: "A consultar", stock: 4 },
            { id: 4, item: "" },
          ],
        },
      ],
    });
    expect(ps).toHaveLength(3);
    expect(ps[0]).toMatchObject({ idAna: "1", nombre: "Café", precioCents: 220, stockMil: null, unidad: "unidad", moneda: "USD" });
    expect(ps[1]).toMatchObject({ idAna: "P-10", precioCents: 450000, stockMil: 12500, unidad: "kg", moneda: "COP", descripcion: "Blanco" });
    expect(ps[2]).toMatchObject({ nombre: "Miel", precioCents: null, unidad: "unidad" });
  });
});
