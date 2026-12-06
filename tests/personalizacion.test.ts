import { beforeEach, describe, expect, it } from "vitest";
import { PERSONALIZACION_NEUTRA, luminancia, normalizar, perfilDelKiosko, temaDe } from "@/lib/personalizacion";
import { MAX_BYTES_IMAGEN, guardarPersonalizacion, imagenDeFondo, imagenDesdeDataUrl, leerPersonalizacion } from "@/lib/personalizacionServidor";
import { frases } from "@/lib/ana/perfil";
import { confirmarPedido } from "@/lib/pedidos";
import { cambiarEstado, pedidosDelTablero, pedidosParaPanel } from "@/lib/tablero";
import { CAFE, ESPECIAS, db, perfilCafe, producto, sembrar } from "./datos";

beforeEach(sembrar);

// PNG de 1 px
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

describe("personalización: lo que se guarda", () => {
  it("sin nada elegido queda el kiosko neutro", () => {
    expect(normalizar(null)).toEqual(PERSONALIZACION_NEUTRA);
    expect(normalizar("cualquier cosa")).toEqual(PERSONALIZACION_NEUTRA);
    expect(PERSONALIZACION_NEUTRA.personaje.tipo).toBe("orbe");
    expect(PERSONALIZACION_NEUTRA.fondo.tipo).toBe("degradado");
  });

  it("descarta lo que no es válido y recorta lo demás", () => {
    const p = normalizar({
      fondo: { tipo: "video", color: "rojo", color2: "#ABCDEF", velo: 400, imagen: "x" },
      acento: "javascript:alert(1)",
      personaje: { tipo: "avatar", tamano: "enorme", modelo: "http://sin-https.test/a.vrm" },
      voz: { id: "../../etc", velocidad: 9 },
      habla: { tono: "Sarcástico", trato: "vos", idioma: "fr", largo: "eterno", saludo: "  Hola   a   todos  ", nombre: "x".repeat(80) },
      textos: { titulo: 7, pago: "a\n\n\n\nb" },
      extra: "no existe",
    });
    expect(p.fondo).toMatchObject({ tipo: "degradado", color: "", color2: "#abcdef", velo: 90 });
    expect(p.acento).toBe("");
    expect(p.personaje).toEqual({ tipo: "avatar", color: "", tamano: "normal", modelo: "" });
    expect(p.voz).toEqual({ id: "", velocidad: 1.2 });
    expect(p.habla).toMatchObject({ tono: "", trato: "", idioma: "", largo: "breve", saludo: "Hola a todos" });
    expect(p.habla.nombre).toHaveLength(30);
    expect(p.textos).toMatchObject({ titulo: "", pago: "a\n\nb" });
    expect(p).not.toHaveProperty("extra");
  });

  it("acepta un modelo propio solo por https", () => {
    expect(normalizar({ personaje: { modelo: " https://cdn.test/mi.vrm " } }).personaje.modelo).toBe("https://cdn.test/mi.vrm");
  });
});

describe("personalización: cómo habla el kiosko", () => {
  it("cambia solo lo que la empresa tocó y deja el resto del asistente general", () => {
    const p = normalizar({ habla: { nombre: "Luna Kiosko", trato: "usted", saludo: "Bienvenido.", despedida: "Vuelva pronto.", indicaciones: "Ofrece el combo del día." } });
    const perfil = perfilDelKiosko(perfilCafe, p);
    expect(perfil).toMatchObject({ asistente: "Luna Kiosko", trato: "usted", saludo: "Bienvenido.", despedida: "Vuelva pronto.", empresa: perfilCafe.empresa, tono: perfilCafe.tono, idioma: perfilCafe.idioma });
    expect(perfil.indicaciones).toContain("Ofrece el combo del día");
    if (perfilCafe.indicaciones) expect(perfil.indicaciones).toContain(perfilCafe.indicaciones.replace(/\.$/, ""));
  });

  it("sin cambios, el kiosko habla igual que el asistente general", () => {
    expect(perfilDelKiosko(perfilCafe, PERSONALIZACION_NEUTRA)).toEqual({ ...perfilCafe, despedida: "", largo: "breve", indicaciones: perfilCafe.indicaciones.trim().replace(/\.$/, "") });
  });

  it("la despedida se dice al cerrar el pedido, después del total", () => {
    const con = frases(perfilDelKiosko(perfilCafe, normalizar({ habla: { despedida: "Vuelva pronto." } })));
    const sin = frases(perfilCafe);
    expect(con.total("$5.00")).toBe(`${sin.total("$5.00")} Vuelva pronto.`);
  });
});

describe("personalización: colores", () => {
  it("sin color propio conserva exactamente el diseño neutro", () => {
    const t = temaDe(PERSONALIZACION_NEUTRA);
    expect(t.claro).toBe(false);
    expect(t.variables).toMatchObject({ "--color-fondo": "#09090b", "--color-panel": "#18181b", "--color-linea": "#2c2c31", "--color-texto": "#f4f4f5", "--color-claro": "#fafafa", "--color-sobre": "#09090b" });
  });

  it("con fondo claro el texto va oscuro y con fondo oscuro, claro", () => {
    const claro = temaDe(normalizar({ fondo: { color: "#f4efe6" } }));
    const oscuro = temaDe(normalizar({ fondo: { color: "#0b2545" } }));
    expect(claro.claro).toBe(true);
    expect(oscuro.claro).toBe(false);
    for (const t of [claro, oscuro]) {
      const fondo = luminancia(t.variables["--color-fondo"]);
      const texto = luminancia(t.variables["--color-texto"]);
      const contraste = (Math.max(fondo, texto) + 0.05) / (Math.min(fondo, texto) + 0.05);
      expect(contraste).toBeGreaterThan(7);
    }
  });

  it("el texto sobre el color de acento siempre se lee", () => {
    expect(temaDe(normalizar({ acento: "#ffb347" })).variables["--color-sobre"]).toBe("#09090b");
    expect(temaDe(normalizar({ acento: "#1d3a8a" })).variables["--color-sobre"]).toBe("#fafafa");
  });

  it("la imagen de fondo solo se usa si hay una guardada", () => {
    expect(temaDe(normalizar({ fondo: { tipo: "imagen" } })).variables["--escena"]).not.toContain("url(");
    expect(temaDe(normalizar({ fondo: { tipo: "imagen", imagen: "abc123", velo: 30 } })).variables["--escena"]).toContain('url("/api/fondo?v=abc123")');
  });
});

describe("personalización: guardar por cuenta", () => {
  it("lo de una empresa no toca a la otra", async () => {
    const r = await guardarPersonalizacion(CAFE, { acento: "#ffb347", textos: { empezar: "Toca y pide" } });
    expect(r.ok).toBe(true);
    const cafe = await leerPersonalizacion(CAFE);
    expect(cafe.acento).toBe("#ffb347");
    expect(cafe.textos.empezar).toBe("Toca y pide");
    expect(cafe.actualizado).not.toBeNull();
    expect(await leerPersonalizacion(ESPECIAS)).toEqual(PERSONALIZACION_NEUTRA);
  });

  it("guarda la imagen de fondo, le pone versión y la quita cuando se pide", async () => {
    const r = await guardarPersonalizacion(CAFE, { fondo: { tipo: "imagen", imagen: "inventada" } }, PNG);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.personalizacion.fondo.imagen).toMatch(/^[0-9a-f]{16}$/);
    expect((await imagenDeFondo(CAFE))?.tipo).toBe("image/png");
    expect(await imagenDeFondo(ESPECIAS)).toBeNull();
    // guardar otra cosa sin mandar imagen deja la que había
    const otra = await guardarPersonalizacion(CAFE, { fondo: { tipo: "imagen" }, acento: "#112233" });
    expect(otra.ok && otra.personalizacion.fondo.imagen).toBe(r.personalizacion.fondo.imagen);
    const sin = await guardarPersonalizacion(CAFE, { fondo: { tipo: "imagen" } }, null);
    expect(sin.ok && sin.personalizacion.fondo.imagen).toBe("");
    expect(await imagenDeFondo(CAFE)).toBeNull();
  });

  it("rechaza lo que no es una imagen admitida o pesa demasiado", async () => {
    expect(imagenDesdeDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe("formato");
    expect(imagenDesdeDataUrl(`data:image/png;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`)).toBe("formato");
    expect(imagenDesdeDataUrl(`data:image/jpeg;base64,${Buffer.alloc(MAX_BYTES_IMAGEN + 1, 0xff).toString("base64")}`)).toBe("tamano");
    const r = await guardarPersonalizacion(CAFE, { acento: "#ffb347" }, "data:text/html;base64,PGI+");
    expect(r.ok).toBe(false);
    expect((await leerPersonalizacion(CAFE)).acento).toBe("");
  });
});

describe("pantalla de pedidos", () => {
  const pedir = async (cuenta: string, nombre: string) => {
    const p = await producto(cuenta, nombre);
    const r = await confirmarPedido(cuenta, [{ productoId: p.id, cantidad: 1000 }], "voz", db);
    if (!r.ok) throw new Error("no se pudo confirmar");
    return (await db.pedido.findFirstOrThrow({ where: { cuenta }, orderBy: { id: "desc" } })).id;
  };

  it("un pedido confirmado entra en preparación, pasa a listo y sale al entregarse", async () => {
    const id = await pedir(CAFE, "Capuchino");
    let t = await pedidosDelTablero(CAFE);
    expect(t.preparando.map((p) => p.numero)).toEqual(["A-0001"]);
    expect(t.preparando[0].items).toEqual([{ nombre: "Capuchino", unidad: "unidad", cantidad: 1000 }]);
    expect(t.listos).toEqual([]);

    expect(await cambiarEstado(CAFE, id, "listo")).toBe(true);
    t = await pedidosDelTablero(CAFE);
    expect(t.preparando).toEqual([]);
    expect(t.listos.map((p) => p.id)).toEqual([id]);

    expect(await cambiarEstado(CAFE, id, "entregado")).toBe(true);
    t = await pedidosDelTablero(CAFE);
    expect([...t.preparando, ...t.listos]).toEqual([]);
  });

  it("una empresa no ve ni mueve los pedidos de otra", async () => {
    const id = await pedir(CAFE, "Capuchino");
    expect(await cambiarEstado(ESPECIAS, id, "listo")).toBe(false);
    expect((await pedidosDelTablero(ESPECIAS)).preparando).toEqual([]);
    expect((await pedidosDelTablero(CAFE)).preparando).toHaveLength(1);
  });

  it("los pedidos viejos sin marcar dejan de mostrarse", async () => {
    const id = await pedir(CAFE, "Capuchino");
    await db.pedido.update({ where: { id }, data: { creadoEn: new Date(Date.now() - 13 * 60 * 60 * 1000) } });
    expect((await pedidosDelTablero(CAFE)).preparando).toEqual([]);
  });

  it("el panel recibe los últimos pedidos y lo vendido desde el comienzo de su día", async () => {
    const viejo = await pedir(CAFE, "Capuchino");
    await db.pedido.update({ where: { id: viejo }, data: { creadoEn: new Date(Date.now() - 30 * 60 * 60 * 1000) } });
    await pedir(CAFE, "Capuchino");
    await pedir(ESPECIAS, "Paprika");
    const r = await pedidosParaPanel(CAFE, new Date(Date.now() - 60 * 60 * 1000), 10);
    expect(r.total).toBe(2);
    expect(r.pedidos.map((p) => p.numero)).toEqual(["A-0002", "A-0001"]);
    expect(r.pedidos[0]).toMatchObject({ canal: "voz", estado: "confirmado", totales: [{ moneda: "USD", monto: 3.5 }] });
    expect(r.hoy.pedidos).toBe(1);
    expect(r.hoy.ventas).toEqual([{ moneda: "USD", monto: 3.5 }]);
    expect(r.hoy.mas_vendidos[0]).toMatchObject({ nombre: "Capuchino", cantidad: 1 });
  });
});
