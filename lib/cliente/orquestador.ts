"use client";
// Orquesta la experiencia: sesión de la cuenta, conversación, carrito, voz y factura.
// Todo lo que el asistente dice por su cuenta (saludo, "¿algo más?") sale del perfil de la cuenta.
import { agregarMensaje, conversacionVacia, fijar, obtener, olvidarCuenta } from "./store";
import { VozElevenLabs, VozNavegador, audioCtx, escuchar, escucharGrabando, fijarIdioma, fijarVelocidad, grabacionSoportada, microfonoSoportado, type MotorVoz } from "./voz";
import { pulso } from "./pulso";
import { api, alTerminarSesion } from "./api";
import type { ConfigVoz, DatosCuenta, FacturaCliente, ProductoCliente, RespuestaAsistente } from "./tipos";
import { frases } from "../ana/perfil";
import { formatoTotales } from "../dinero";
import { formatoCantidad, reglaDe } from "../unidades";

let voz: MotorVoz | null = null;
let ultimoCanal: "voz" | "texto" | "tactil" = "tactil";
let detenerEscucha: (() => void) | null = null;
let turno = 0; // invalida respuestas viejas al reiniciar
let cfgVoz: ConfigVoz = { tts: "navegador", stt: "navegador" };
let enviando = false;
/** la voz cambió en el panel: el motor se renueva antes de la próxima frase */
let estrenarVoz = false;

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fr = () => frases(obtener().perfil);

function motor() {
  // motor() solo se llama al empezar una frase nueva o al callar la que suena: es buen momento para el cambio
  if (estrenarVoz) {
    voz?.callar();
    voz = null;
    estrenarVoz = false;
  }
  if (!voz) voz = cfgVoz.tts === "elevenlabs" ? new VozElevenLabs() : new VozNavegador();
  return voz;
}

/** Corta voz, micrófono y respuestas en curso (al cambiar de cuenta o empezar de nuevo). */
function silenciar() {
  turno++;
  voz?.callar();
  detenerEscucha?.();
  detenerEscucha = null;
  pulso.mic = 0;
}

// ---------- sesión y datos de la cuenta ----------

function aplicarCuenta(d: DatosCuenta) {
  const antes = obtener();
  const otraCuenta = antes.correo !== d.correo;
  // otra voz, otra velocidad u otro idioma: lo que ya estaba generado con la voz anterior no sirve
  const vozDe = (p: DatosCuenta["personalizacion"], idioma: string) => `${p.voz.id}|${p.voz.velocidad}|${idioma}`;
  const otraVoz = cfgVoz.tts !== d.voz.tts || (!otraCuenta && vozDe(antes.personalizacion, antes.perfil.idioma) !== vozDe(d.personalizacion, d.perfil.idioma));
  cfgVoz = d.voz;
  fijarIdioma(d.perfil.idioma);
  fijarVelocidad(d.personalizacion.voz.velocidad);
  if (otraCuenta) {
    // cada cuenta tiene su propio asistente: no se reutiliza nada de la anterior (ni el audio en memoria)
    silenciar();
    voz = null;
    estrenarVoz = false;
  } else if (otraVoz) {
    // la empresa cambió la voz en el panel: se estrena en la siguiente frase, sin cortar la que suena
    estrenarVoz = true;
  }
  if (otraCuenta) olvidarCuenta("kiosko");
  fijar({ pantalla: "kiosko", correo: d.correo, perfil: d.perfil, personalizacion: d.personalizacion, productos: d.productos, conectado: d.conectado, sinInventario: d.sinInventario });
  if (cfgVoz.tts === "elevenlabs" && !obtener().iniciado) {
    // el saludo se genera de antemano para que suene sin espera al primer toque
    const m = motor();
    if (m instanceof VozElevenLabs) m.precargar(fr().saludo);
  }
}

/** Averigua si hay sesión en este kiosko y trae los datos de su cuenta. */
export async function cargarCuenta(forzar = false): Promise<boolean> {
  const res = await api(`/api/cuenta${forzar ? "?forzar=1" : ""}`).catch(() => null);
  if (!res) {
    if (obtener().pantalla === "cargando") setTimeout(() => void cargarCuenta(), 3000); // sin red: se reintenta
    return false;
  }
  if (res.status === 401) {
    if (obtener().pantalla !== "acceso") olvidarCuenta("acceso");
    return false;
  }
  if (!res.ok) return false;
  aplicarCuenta((await res.json()) as DatosCuenta);
  return true;
}

/** Refresco periódico: lo que la empresa cambie en ANA (precios, productos, su asistente) llega solo. */
export async function refrescarCuenta() {
  const e = obtener();
  if (e.pantalla !== "kiosko" || e.estado === "pensando") return;
  await cargarCuenta();
}

export async function entrar(correo: string, clave: string): Promise<string | null> {
  const res = await fetch("/api/sesion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ correo, clave }) }).catch(() => null);
  if (!res) return "No hay conexión con el servidor.";
  if (!res.ok) return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "No se pudo iniciar sesión.";
  return (await cargarCuenta(true)) ? null : "No se pudieron leer los datos de la cuenta.";
}

/** Modo gestión: pide la contraseña de la cuenta antes de salir o abrir el panel. */
export async function abrirGestion(clave: string): Promise<string | null> {
  const res = await api("/api/sesion/gestion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clave }) }).catch(() => null);
  if (!res) return "No hay conexión con el servidor.";
  return res.ok ? null : ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "No se pudo comprobar la contraseña.";
}

export async function salir(): Promise<string | null> {
  const res = await fetch("/api/sesion", { method: "DELETE" }).catch(() => null);
  if (!res?.ok) return ((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "No se pudo cerrar la sesión.";
  silenciar();
  voz = null;
  olvidarCuenta("acceso");
  return null;
}

alTerminarSesion(() => {
  silenciar();
  voz = null;
  olvidarCuenta("acceso");
});

// ---------- conversación ----------

const usarGrabacion = () => cfgVoz.stt !== "navegador" && grabacionSoportada();

export async function decir(texto: string) {
  agregarMensaje("asistente", texto);
  fijar({ estado: "hablando" });
  try {
    if (obtener().vozDisponible) await motor().hablar(texto);
    else await esperar(Math.min(4000, 900 + texto.length * 35));
  } finally {
    fijar((e) => (e.estado === "hablando" ? { estado: "reposo" } : {}));
  }
}

/** Primer toque del cliente: desbloquea audio y micrófono, y el asistente saluda. */
export async function comenzar() {
  if (obtener().iniciado) return;
  audioCtx(); // se desbloquea el audio dentro del gesto del usuario (requisito de los navegadores)
  motor();
  const miTurno = ++turno;
  fijar({ iniciado: true, microfonoDisponible: usarGrabacion() || microfonoSoportado() });
  ultimoCanal = "voz";
  const saludo = fr().saludo;
  await decir(saludo);
  escucharSiPregunta(saludo, miTurno);
}

/** En el kiosko nadie escribe: si el asistente terminó con una pregunta, vuelve a escuchar solo. */
function escucharSiPregunta(frase: string, miTurno = turno) {
  const e = obtener();
  if (miTurno !== turno || !e.microfonoDisponible || ultimoCanal === "tactil" || e.fase !== "pedido" || e.pantalla !== "kiosko") return;
  if (/\?\s*$/.test(frase) && e.estado === "reposo") iniciarEscucha();
}

export async function enviarMensaje(texto: string, canal: "voz" | "texto") {
  const t = texto.trim();
  if (!t) return;
  ultimoCanal = canal;
  motor().callar();
  agregarMensaje("cliente", t);
  fijar({ estado: "pensando", textoParcial: "" });
  const miTurno = ++turno;
  const e = obtener();
  let r: RespuestaAsistente;
  try {
    const res = await api("/api/asistente", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mensaje: t,
        canal,
        carrito: e.carrito,
        esperandoConfirmacion: e.esperandoConfirmacion,
        sugerencia: e.sugerencia,
        historial: e.mensajes.slice(-10).map((m) => ({ rol: m.rol, texto: m.texto })),
      }),
    });
    if (!res.ok) throw new Error(String(res.status));
    r = await res.json();
  } catch {
    if (miTurno !== turno) return;
    fijar({ estado: "reposo" });
    if (obtener().pantalla === "kiosko") await decir(fr().sinConexion);
    return;
  }
  if (miTurno !== turno) return;
  const antes = new Set(e.carrito.map((i) => `${i.productoId}:${i.cantidad}`));
  const nuevo = r.carrito.find((i) => !antes.has(`${i.productoId}:${i.cantidad}`));
  fijar({
    carrito: r.carrito,
    esperandoConfirmacion: r.esperandoConfirmacion,
    ultimoAgregado: nuevo?.productoId ?? null,
    proveedor: r.proveedor,
    sugerencia: r.sugerencia ?? [],
    // si no entendió o hay varias opciones, se abre el menú para que el cliente toque
    ...(r.abrirMenu ? { menuAbierto: true, categoriaMenu: r.categoriaMenu ?? null } : nuevo ? { menuAbierto: false } : {}),
    // si el pedido se armó hablando, se despliega el detalle para que el cliente lo revise
    carritoAbierto: nuevo && r.carrito.length > 1 ? true : obtener().carritoAbierto,
  });
  if (r.factura) {
    await cerrarConFactura(r.factura, r.respuesta);
    return;
  }
  await decir(r.respuesta);
  escucharSiPregunta(r.respuesta, miTurno);
}

// ---------- recomendaciones y menú ----------
export function aceptarSugerencia() {
  const { sugerencia } = obtener();
  if (!sugerencia.length) return;
  ultimoCanal = "tactil";
  detenerEscucha?.();
  fijar((e) => {
    const carrito = [...e.carrito];
    for (const s of sugerencia) {
      const i = carrito.findIndex((c) => c.productoId === s.productoId);
      if (i >= 0) carrito[i] = { ...carrito[i], cantidad: carrito[i].cantidad + s.cantidad };
      else carrito.push({ ...s });
    }
    return { carrito, sugerencia: [], esperandoConfirmacion: true, ultimoAgregado: sugerencia[0].productoId, carritoAbierto: true };
  });
  void decir(fr().agregados);
}

export function rechazarSugerencia() {
  fijar({ sugerencia: [] });
  ultimoCanal = "tactil";
  void decir(fr().queMas);
}

export function abrirMenu(categoria: string | null = null) {
  fijar({ menuAbierto: true, categoriaMenu: categoria });
}
export function cerrarMenu() {
  fijar({ menuAbierto: false, categoriaMenu: null });
}

// ---------- táctil ----------
export function agregarTactil(p: ProductoCliente, cantidad: number) {
  ultimoCanal = "tactil";
  fijar((e) => {
    const existe = e.carrito.find((i) => i.productoId === p.id);
    const carrito = existe ? e.carrito.map((i) => (i.productoId === p.id ? { ...i, cantidad: i.cantidad + cantidad } : i)) : [...e.carrito, { productoId: p.id, cantidad }];
    return { carrito, esperandoConfirmacion: true, ultimoAgregado: p.id };
  });
  if (obtener().estado !== "hablando") void decir(fr().algoMas);
}

export function cambiarCantidad(p: ProductoCliente, cantidad: number) {
  fijar((e) => ({
    // por debajo de lo mínimo que se vende, la línea se quita
    carrito: cantidad < reglaDe(p.unidad).min ? e.carrito.filter((i) => i.productoId !== p.id) : e.carrito.map((i) => (i.productoId === p.id ? { ...i, cantidad } : i)),
  }));
  if (!obtener().carrito.length) fijar({ esperandoConfirmacion: false });
}

export async function confirmarTactil() {
  const e = obtener();
  if (!e.carrito.length || e.estado === "pensando") return;
  motor().callar();
  detenerEscucha?.();
  fijar({ estado: "pensando" });
  const miTurno = ++turno;
  const res = await api("/api/pedidos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: e.carrito, canal: ultimoCanal }),
  }).catch(() => null);
  if (miTurno !== turno) return;
  const data = res ? await res.json().catch(() => null) : null;
  if (!res || !data || (!res.ok && res.status !== 409)) {
    fijar({ estado: "reposo" });
    if (obtener().pantalla === "kiosko") await decir(fr().noRegistro);
    return;
  }
  if (!data.ok) {
    const sin = (data.rechazadas ?? []).map((x: { nombre: string; unidad: string; disponibles: number }) => `${x.nombre} (${formatoCantidad(x.disponibles, x.unidad)})`).join(", ");
    fijar({ estado: "reposo" });
    await decir(fr().noAlcanza(sin));
    await cargarCuenta(true);
    return;
  }
  let frase = data.frase as string;
  if (data.rechazadas?.length) frase = `${fr().fuera(data.rechazadas.map((x: { nombre: string }) => x.nombre).join(", "))} ${frase}`;
  await cerrarConFactura(data.factura, frase);
}

// ---------- cierre ----------
async function cerrarConFactura(factura: FacturaCliente, frase: string) {
  const miTurno = turno;
  fijar({ factura, esperandoConfirmacion: false, estado: "reposo", carritoAbierto: false, menuAbierto: false, sugerencia: [] });
  void cargarCuenta(true); // existencias al día después de la venta
  await decir(frase || fr().total(formatoTotales(factura.totales)));
  if (miTurno !== turno) return;
  fijar({ fase: "factura" });
}

export async function nuevoPedido() {
  silenciar();
  fijar(conversacionVacia());
  const miTurno = turno;
  await esperar(500);
  if (miTurno !== turno) return;
  const frase = fr().otraVez;
  ultimoCanal = "voz";
  await decir(frase);
  escucharSiPregunta(frase, miTurno);
}

// ---------- micrófono ----------
const sinMicrofono = (err: string) => {
  if (err === "not-allowed" || err === "service-not-allowed" || err === "no_soportado") {
    fijar({ microfonoDisponible: false });
    agregarMensaje("asistente", fr().sinMicrofono);
    abrirMenu();
  }
};

export function iniciarEscucha() {
  if (obtener().estado === "escuchando") {
    detenerEscucha?.();
    return;
  }
  motor().callar();
  fijar({ estado: "escuchando", textoParcial: "" });
  const fin = () => {
    detenerEscucha = null;
    pulso.mic = 0;
    fijar((e) => (e.estado === "escuchando" || (e.estado === "pensando" && !enviando) ? { estado: "reposo", textoParcial: "" } : {}));
  };
  if (usarGrabacion()) {
    detenerEscucha = escucharGrabando({
      onNivel: (n) => (pulso.mic = n),
      onHablando: () => fijar({ textoParcial: "" }),
      onProcesando: () => fijar({ estado: "pensando" }),
      onFinal: (t) => {
        enviando = true;
        void enviarMensaje(t, "voz").finally(() => (enviando = false));
      },
      onFin: fin,
      onError: (err) => {
        if (err === "stt") {
          fijar({ estado: "reposo" });
          void decir(fr().noEscuche).then(() => abrirMenu());
        } else sinMicrofono(err);
      },
    });
    return;
  }
  // el reconocimiento del navegador no da el volumen: el orbe usa un pulso suave propio
  pulso.mic = 0.35;
  detenerEscucha = escuchar({
    onParcial: (t) => fijar({ textoParcial: t }),
    onFinal: (t) => void enviarMensaje(t, "voz"),
    onFin: fin,
    onError: sinMicrofono,
  });
}
