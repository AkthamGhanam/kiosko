// Mantiene al día la copia que el kiosko guarda de cada cuenta: su ficha (cómo es y cómo habla su
// asistente) y su inventario, que son los que la empresa carga en el panel de ANA.
//
// Existencias: ANA es la fuente. El kiosko descuenta al vender (de forma atómica, en su base) y anota
// lo vendido como "pendiente" hasta que logra descontarlo en el inventario de ANA. Mientras tanto,
// lo disponible es: existencias de ANA − pendiente. Así el kiosko nunca vende de más aunque ANA no responda.
import { prisma } from "../db";
import { avisarCambio } from "../eventos";
import { ANA } from "./config";
import { guardarInventario, productosDe, traerFicha, traerInventario, aNumero, type InventarioAna, type ProductoAna } from "./cliente";
import { PERFIL_NEUTRO, perfilDesdeFicha, perfilGuardado, type Perfil } from "./perfil";
import { perfilDelKiosko, type Personalizacion } from "../personalizacion";
import { leerPersonalizacion } from "../personalizacionServidor";
import type { Sesion } from "./sesion";

export type EstadoCuenta = {
  /** Perfil con el que atiende el kiosko: el del asistente de la cuenta con lo que cambió solo para el kiosko. */
  perfil: Perfil;
  /** Lo que la empresa eligió para su kiosko en el panel (Empresa → Kiosko). */
  personalizacion: Personalizacion;
  /** false si no se pudo hablar con ANA y se está usando la última copia guardada. */
  conectado: boolean;
  /** La cuenta existe en ANA pero todavía no cargó inventario. */
  sinInventario: boolean;
};

// Una sola sincronización o envío a la vez por cuenta (dentro de este proceso).
const colas = new Map<string, Promise<unknown>>();
function enCola<T>(cuenta: string, tarea: () => Promise<T>): Promise<T> {
  const anterior = colas.get(cuenta) ?? Promise.resolve();
  const sigue = anterior.catch(() => {}).then(tarea);
  colas.set(cuenta, sigue);
  void sigue.catch(() => {}).finally(() => colas.get(cuenta) === sigue && colas.delete(cuenta));
  return sigue;
}

/** Lo que viene de ANA (se reutiliza un rato). La personalización del kiosko no: se lee de la base cada vez. */
type CopiaAna = { perfil: Perfil; conectado: boolean; sinInventario: boolean };
const recientes = new Map<string, { en: number; estado: CopiaAna }>();

/** Para las pruebas: olvida las copias en memoria. */
export function olvidarCopias() {
  recientes.clear();
}

/**
 * Trae la ficha y el inventario de la cuenta desde ANA y actualiza la copia local.
 * Se reutiliza la última copia durante ANA_SINCRONIZAR_SEGUNDOS salvo que se pida `forzar`.
 */
export async function sincronizar(sesion: Sesion, opciones: { forzar?: boolean } = {}): Promise<EstadoCuenta> {
  const [copia, personalizacion] = await Promise.all([copiaDeAna(sesion, opciones), leerPersonalizacion(sesion.cuenta)]);
  return { ...copia, perfil: perfilDelKiosko(copia.perfil, personalizacion), personalizacion };
}

async function copiaDeAna(sesion: Sesion, opciones: { forzar?: boolean }): Promise<CopiaAna> {
  const reciente = recientes.get(sesion.cuenta);
  if (!opciones.forzar && reciente && Date.now() - reciente.en < ANA.segundosCopia * 1000) return reciente.estado;
  return enCola(sesion.cuenta, async () => {
    const otra = recientes.get(sesion.cuenta);
    if (!opciones.forzar && otra && Date.now() - otra.en < ANA.segundosCopia * 1000) return otra.estado;
    const estado = await sincronizarAhora(sesion);
    // sin conexión se reintenta pronto, no al cabo de un minuto
    recientes.set(sesion.cuenta, { en: estado.conectado ? Date.now() : Date.now() - (ANA.segundosCopia - 10) * 1000, estado });
    return estado;
  });
}

async function sincronizarAhora(sesion: Sesion): Promise<CopiaAna> {
  const { cuenta } = sesion;
  const [ficha, inventario] = await Promise.allSettled([traerFicha(sesion), traerInventario(sesion)]);
  const guardada = await prisma.cuenta.findUnique({ where: { clave: cuenta } });
  let perfil = perfilGuardado(guardada?.perfil);
  const conectado = ficha.status === "fulfilled" && inventario.status === "fulfilled";
  if (ficha.status === "rejected") console.warn(`[ANA] no se pudo leer la ficha de ${cuenta}:`, (ficha.reason as Error).message);
  if (inventario.status === "rejected") console.warn(`[ANA] no se pudo leer el inventario de ${cuenta}:`, (inventario.reason as Error).message);

  if (ficha.status === "fulfilled") {
    perfil = ficha.value ? perfilDesdeFicha(ficha.value) : { ...PERFIL_NEUTRO };
    const json = JSON.stringify(perfil);
    await prisma.cuenta.upsert({
      where: { clave: cuenta },
      create: { clave: cuenta, perfil: json, sincronizadoEn: new Date() },
      update: { perfil: json, sincronizadoEn: new Date() },
    });
  } else if (!guardada) {
    await prisma.cuenta.upsert({ where: { clave: cuenta }, create: { clave: cuenta }, update: {} });
  }

  let sinInventario = false;
  if (inventario.status === "fulfilled") {
    const productos = productosDe(inventario.value);
    sinInventario = productos.length === 0;
    if (await aplicarInventario(cuenta, productos)) avisarCambio(cuenta, "inventario");
  } else {
    sinInventario = (await prisma.producto.count({ where: { cuenta, activo: true } })) === 0;
  }
  return { perfil, conectado, sinInventario };
}

/** Deja el catálogo local igual al inventario de ANA. Devuelve true si algo cambió. */
export async function aplicarInventario(cuenta: string, productos: ProductoAna[]): Promise<boolean> {
  const existentes = new Map((await prisma.producto.findMany({ where: { cuenta } })).map((p) => [p.idAna, p]));
  let cambio = false;
  const vigentes = new Set<string>();
  for (const a of productos) {
    vigentes.add(a.idAna);
    const vendible = a.precioCents !== null;
    const datos = { nombre: a.nombre, categoria: a.categoria, descripcion: a.descripcion, unidad: a.unidad, moneda: a.moneda, precioCents: a.precioCents ?? 0, activo: vendible };
    const e = existentes.get(a.idAna);
    if (!e) {
      await prisma.producto.create({ data: { cuenta, idAna: a.idAna, ...datos, stockMil: a.stockMil } });
      cambio = true;
      continue;
    }
    // lo disponible es lo que dice ANA menos lo vendido aquí que ANA todavía no descontó
    let actual = e;
    for (let intento = 0; intento < 4; intento++) {
      const stockMil = a.stockMil === null ? null : Math.max(0, a.stockMil - actual.pendienteMil);
      const igual = (Object.keys(datos) as (keyof typeof datos)[]).every((k) => actual[k] === datos[k]) && actual.stockMil === stockMil;
      if (igual) break;
      // solo se escribe si nadie vendió este producto mientras tanto (si no, se recalcula)
      const r = await prisma.producto.updateMany({ where: { id: actual.id, pendienteMil: actual.pendienteMil }, data: { ...datos, stockMil } });
      if (r.count) {
        cambio = true;
        break;
      }
      actual = await prisma.producto.findUniqueOrThrow({ where: { id: e.id } });
    }
  }
  // lo que ya no está en el inventario de ANA deja de venderse (los pedidos anteriores lo conservan)
  const quitados = [...existentes.values()].filter((p) => p.activo && !vigentes.has(p.idAna)).map((p) => p.id);
  if (quitados.length) {
    await prisma.producto.updateMany({ where: { id: { in: quitados } }, data: { activo: false } });
    cambio = true;
  }
  return cambio;
}

const redondo = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Descuenta en el inventario de ANA lo vendido en el kiosko que sigue pendiente.
 * ANA-AI solo permite reemplazar el inventario completo, así que se lee, se restan las existencias de
 * los productos vendidos (sin tocar nada más) y se guarda. Si falla, lo pendiente se conserva y se
 * reintenta en la próxima venta o sincronización. Devuelve cuántos productos se descontaron.
 */
export function descontarEnAna(sesion: Sesion): Promise<number> {
  if (!ANA.descontar) return Promise.resolve(0);
  return enCola(sesion.cuenta, async () => {
    const pendientes = await prisma.producto.findMany({ where: { cuenta: sesion.cuenta, pendienteMil: { gt: 0 } } });
    if (!pendientes.length) return 0;
    let inventario: InventarioAna | null;
    try {
      inventario = await traerInventario(sesion);
    } catch (e) {
      console.warn(`[ANA] no se pudo descontar el inventario de ${sesion.cuenta}:`, (e as Error).message);
      return 0;
    }
    const porId = new Map(pendientes.map((p) => [p.idAna, p]));
    const enviados = new Map<number, number>(); // id local -> milésimas descontadas en ANA
    for (const compania of inventario?.companies ?? []) {
      for (const prod of compania?.inventory ?? []) {
        const nombre = String(prod.item ?? "").trim();
        const p = porId.get(String(prod.id ?? "").trim() || `nombre:${nombre.toLowerCase()}`);
        const stock = aNumero(prod.stock);
        if (!p || enviados.has(p.id) || stock === null) continue;
        prod.stock = redondo(Math.max(0, stock - p.pendienteMil / 1000));
        enviados.set(p.id, p.pendienteMil);
      }
    }
    if (enviados.size && inventario) {
      try {
        await guardarInventario(sesion, inventario);
      } catch (e) {
        console.warn(`[ANA] no se pudo guardar el inventario de ${sesion.cuenta}:`, (e as Error).message);
        return 0;
      }
    }
    for (const p of pendientes) {
      // lo que ANA ya no tiene en su inventario (o no lleva existencias) no queda pendiente para siempre
      const mil = enviados.get(p.id) ?? p.pendienteMil;
      await prisma.producto.updateMany({ where: { id: p.id, pendienteMil: { gte: mil } }, data: { pendienteMil: { decrement: mil } } });
    }
    return enviados.size;
  });
}
