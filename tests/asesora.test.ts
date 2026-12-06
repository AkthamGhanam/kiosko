import { describe, expect, it } from "vitest";
import { armarVista, filtrar, raiz } from "@/lib/asesora/catalogo";
import { CATALOGO_DEMO } from "@/lib/asesora/demo";
import { aVista } from "@/lib/asesora/desdeKiosko";
import { ejecutarUI } from "@/lib/asesora/herramientas";
import { interpretar, responderLocal } from "@/lib/asesora/local";
import { ESTADO_INICIAL, transicion, type Estado } from "@/lib/asesora/maquina";
import { POLITICA, vigilar } from "@/lib/asesora/presencia";
import { promptAsesora } from "@/lib/asesora/prompt";
import { VISTA_CERRADA, type RespuestaTurno } from "@/lib/asesora/tipos";
import { estimar, visemaEn, desdeAlineacion } from "@/lib/asesora/visemas";
import { PERFIL_NEUTRO } from "@/lib/ana/perfil";

const C = CATALOGO_DEMO;

describe("catálogo", () => {
  it("raíz sin género ni número", () => {
    expect(raiz("negras")).toBe(raiz("negro"));
    expect(raiz("azules")).toBe(raiz("azul"));
    expect(raiz("grises")).toBe(raiz("gris"));
  });
  it("filtra por atributo, categoría y precio", () => {
    expect(filtrar(C, { atributos: ["negras"] }).every((p) => p.atributos.includes("negro"))).toBe(true);
    expect(filtrar(C, { categoria: "zapatillas" })).toHaveLength(5);
    expect(filtrar(C, { precioMaxCents: 5000 }).every((p) => p.precioCents <= 5000)).toBe(true);
    expect(filtrar(C, { orden: "precio_asc" })[0].nombre).toBe("Gorra Ligera");
  });
  it("pagina de a 4", () => {
    const v = armarVista(C, {});
    expect(v.visibles).toHaveLength(4);
    expect(v.total).toBe(C.length);
    expect(armarVista(C, {}, 99).pagina).toBe(2);
  });
});

describe("herramientas", () => {
  it("mostrar → filtrar → enfocar → ocultar", () => {
    let v = ejecutarUI(C, VISTA_CERRADA, { nombre: "mostrar_catalogo", argumentos: { categoria: "Zapatillas" } }).vista;
    expect(v.abierto).toBe(true);
    expect(v.total).toBe(5);
    v = ejecutarUI(C, v, { nombre: "filtrar_catalogo", argumentos: { atributos: ["negro"] } }).vista;
    expect(v.total).toBe(2);
    const r = ejecutarUI(C, v, { nombre: "enfocar_producto", argumentos: { posicion: 2 } });
    expect(r.vista.foco).toBe(v.visibles[1]);
    expect(r.paraModelo.enfocado).toBeTruthy();
    expect(ejecutarUI(C, r.vista, { nombre: "ocultar_catalogo", argumentos: {} }).vista.abierto).toBe(false);
  });
  it("errores vuelven al modelo, no lanzan", () => {
    const v = armarVista(C, {});
    expect(ejecutarUI(C, v, { nombre: "enfocar_producto", argumentos: { posicion: 9 } }).paraModelo.error).toBeTruthy();
    expect(ejecutarUI(C, v, { nombre: "filtrar_catalogo", argumentos: { precio_max: "barato" } }).paraModelo.error).toBe("argumentos inválidos");
    // un filtro imposible no deja la pantalla vacía
    const r = ejecutarUI(C, v, { nombre: "filtrar_catalogo", argumentos: { atributos: ["fucsia"] } });
    expect(r.vista.visibles.length).toBeGreaterThan(0);
    expect(r.paraModelo.aviso).toBeTruthy();
  });
  it("finalizar reinicia", () => {
    const r = ejecutarUI(C, armarVista(C, {}), { nombre: "finalizar_conversacion", argumentos: {} });
    expect(r.finalizar).toBe(true);
    expect(r.vista.abierto).toBe(false);
  });
});

describe("intérprete local", () => {
  const abierta = armarVista(C, {});
  it.each([
    ["muéstrame las zapatillas", VISTA_CERRADA, "mostrar_catalogo"],
    ["¿qué tienes?", VISTA_CERRADA, "mostrar_catalogo"],
    ["fíltralos por color negro", abierta, "filtrar_catalogo"],
    ["muéstrame el segundo", abierta, "enfocar_producto"],
    ["la tercera", abierta, "enfocar_producto"],
    ["muéstrame más", abierta, "cambiar_pagina"],
    ["cierra el catálogo", abierta, "ocultar_catalogo"],
    ["gracias, eso es todo", abierta, "finalizar_conversacion"],
    ["los más baratos", abierta, "filtrar_catalogo"],
  ])("%s → %s", (frase, vista, herramienta) => {
    expect(interpretar(frase, C, vista)[0]?.nombre).toBe(herramienta);
  });
  it("menos de 70 dólares", () => {
    const [l] = interpretar("algo de menos de 70", C, VISTA_CERRADA);
    expect(l.argumentos.precio_max).toBe(70);
  });
  it("respuesta corta y apta para voz", () => {
    const r = responderLocal("muéstrame las zapatillas negras", C, VISTA_CERRADA);
    expect(r.vista.abierto).toBe(true);
    expect(r.texto.split(" ").length).toBeLessThanOrEqual(25);
  });
});

describe("máquina de estados", () => {
  const resp = (vista = armarVista(C, {}), finalizar = false): RespuestaTurno => ({ texto: "Aquí tienes.", vista, finalizar, herramientas: [], proveedor: "test" });
  const run = (s: Estado, ...es: Parameters<typeof transicion>[1][]) => es.reduce(transicion, s);

  it("ciclo completo: reposo → escuchando → procesando → hablando → reposo", () => {
    let s = run(ESTADO_INICIAL, { tipo: "VOZ_DETECTADA", ahora: 1 });
    expect(s.voz).toBe("ESCUCHANDO");
    s = transicion(s, { tipo: "FRASE", texto: "muéstrame zapatillas", ahora: 2 });
    expect([s.voz, s.sesion]).toEqual(["PROCESANDO", "ACTIVA"]);
    s = transicion(s, { tipo: "RESPUESTA", turno: s.turno, respuesta: resp() });
    expect(s.voz).toBe("HABLANDO");
    expect(s.vista.abierto).toBe(true); // regiones paralelas: hablando Y catálogo abierto
    s = transicion(s, { tipo: "HABLA_FIN" });
    expect(s.voz).toBe("REPOSO");
    expect(s.vista.abierto).toBe(true);
  });
  it("descarta respuestas de un turno viejo (también tras reiniciar)", () => {
    let s = run(ESTADO_INICIAL, { tipo: "FRASE", texto: "hola", ahora: 1 });
    const viejo = s.turno;
    s = run(s, { tipo: "REINICIAR" }, { tipo: "FRASE", texto: "otra persona", ahora: 2 });
    expect(s.turno).not.toBe(viejo);
    expect(transicion(s, { tipo: "RESPUESTA", turno: viejo, respuesta: resp() }).voz).toBe("PROCESANDO");
  });
  it("ignora el micrófono mientras habla (semidúplex)", () => {
    const s = { ...ESTADO_INICIAL, voz: "HABLANDO" as const };
    expect(transicion(s, { tipo: "FRASE", texto: "eco de su propia voz", ahora: 1 })).toBe(s);
  });
  it("despedida: al terminar de hablar vuelve al estado inicial", () => {
    let s = run(ESTADO_INICIAL, { tipo: "FRASE", texto: "adiós", ahora: 1 });
    s = transicion(s, { tipo: "RESPUESTA", turno: s.turno, respuesta: resp(VISTA_CERRADA, true) });
    s = transicion(s, { tipo: "HABLA_FIN" });
    expect([s.sesion, s.historial.length, s.vista.abierto]).toEqual(["ESPERANDO", 0, false]);
  });
});

describe("inactividad (el siguiente cliente no hereda la sesión)", () => {
  const activa: Estado = { ...ESTADO_INICIAL, sesion: "ACTIVA", voz: "REPOSO", ultimaActividad: 0, vista: armarVista(C, {}), historial: [{ rol: "cliente", texto: "x" }] };
  it("avisa, luego reinicia", () => {
    expect(vigilar(activa, POLITICA.avisoMs - 1, null)).toBeNull();
    const a = vigilar(activa, POLITICA.avisoMs, null)!;
    expect(a.evento?.tipo).toBe("AVISO_INACTIVIDAD");
    expect(a.decir).toBeTruthy();
    const comprobando = transicion(activa, a.evento!);
    expect(vigilar(comprobando, POLITICA.avisoMs + POLITICA.cierreMs, null)?.evento?.tipo).toBe("REINICIAR");
    expect(transicion(comprobando, { tipo: "REINICIAR" }).historial).toHaveLength(0);
  });
  it("no corta mientras alguien habla", () => {
    expect(vigilar({ ...activa, voz: "HABLANDO" }, 999_999, null)).toBeNull();
  });
  it("sensor: la persona se fue → reinicio directo", () => {
    expect(vigilar(activa, 10_000, 10_000 - POLITICA.ausenciaMs)?.evento?.tipo).toBe("REINICIAR");
  });
  it("responder en el aviso reactiva la sesión", () => {
    const comprobando = { ...activa, sesion: "COMPROBANDO" as const };
    expect(transicion(comprobando, { tipo: "FRASE", texto: "sí, sigo aquí", ahora: 1 }).sesion).toBe("ACTIVA");
  });
});

describe("visemas", () => {
  it("estima una línea de tiempo y la consulta", () => {
    const m = estimar("Hola, mira esto.");
    expect(m[0].t).toBe(0);
    expect(visemaEn(m, -1)).toBe("sil");
    expect(visemaEn(m, 999)).toBe("sil");
    expect(m.some((x) => x.v === "O")).toBe(true);
  });
  it("convierte la alineación de ElevenLabs", () => {
    const chars = [..."mapa"];
    const m = desdeAlineacion({ characters: chars, character_start_times_seconds: [0, 0.1, 0.2, 0.3] });
    expect(m.map((x) => x.v)).toEqual(["PP", "aa", "PP", "aa", "sil"]);
  });
});

describe("datos de la cuenta y prompt", () => {
  it("reconoce el color en nombre o descripción", () => {
    const base = { id: 1, idAna: "a", categoria: "Ropa", unidad: "unidad", moneda: "USD", precioCents: 1000, stockMil: null };
    expect(aVista({ ...base, nombre: "Camisa Negra", descripcion: "" }).atributos).toEqual(["negro"]);
    expect(aVista({ ...base, nombre: "Blusa hermosa", descripcion: "" }).atributos).toEqual([]);
  });
  it("el prompt incluye la pantalla actual y las reglas de herramientas", () => {
    const p = promptAsesora({ ...PERFIL_NEUTRO, asistente: "Lía", empresa: "Tienda" }, C, armarVista(C, {}));
    expect(p).toContain("Lía");
    expect(p).toContain('"posicion":1');
    expect(p).toContain("mostrar_catalogo");
  });
});
