// Lógica de pedidos e inventario. Precios, totales y existencias salen SIEMPRE de la base de datos,
// y siempre dentro de la cuenta de la sesión: ninguna función acepta productos de otra cuenta.
import { Prisma, type PrismaClient, type Producto as FilaProducto } from "@prisma/client";
import { prisma } from "./db";
import { subtotalCents, totales, type Total } from "./dinero";
import { avisarCambio } from "./eventos";
import { cantidadValida } from "./unidades";
import type { Canal, ItemCarrito } from "./esquemas";

/** Producto del catálogo de una cuenta, con números normales (la base los guarda como Float). */
export type ProductoKiosko = {
  id: number;
  idAna: string;
  nombre: string;
  categoria: string;
  descripcion: string;
  unidad: string;
  moneda: string;
  precioCents: number;
  /** null: sin control de existencias (siempre disponible). */
  stockMil: number | null;
};

export const aProducto = (f: FilaProducto): ProductoKiosko => ({
  id: f.id,
  idAna: f.idAna,
  nombre: f.nombre,
  categoria: f.categoria,
  descripcion: f.descripcion,
  unidad: f.unidad,
  moneda: f.moneda,
  precioCents: Math.round(f.precioCents),
  stockMil: f.stockMil === null ? null : Math.round(f.stockMil),
});

/** ¿Alcanzan las existencias para `mil`? Sin control de existencias siempre alcanza. */
export const alcanza = (p: { stockMil: number | null }, mil: number) => p.stockMil === null || p.stockMil >= mil;

export type LineaCotizada = {
  productoId: number;
  nombre: string;
  unidad: string;
  moneda: string;
  cantidad: number;
  precioCents: number;
  subtotalCents: number;
  stockMil: number | null;
  alcanza: boolean;
};

export type Cotizacion = {
  lineas: LineaCotizada[];
  totales: Total[];
  /** ids que no existen en el catálogo de la cuenta */
  desconocidos: number[];
};

/** Junta líneas repetidas del mismo producto sumando cantidades. */
export function unificar(items: ItemCarrito[]): ItemCarrito[] {
  const m = new Map<number, number>();
  for (const it of items) m.set(it.productoId, (m.get(it.productoId) ?? 0) + it.cantidad);
  return [...m.entries()].map(([productoId, cantidad]) => ({ productoId, cantidad }));
}

export function cotizarCon(items: ItemCarrito[], productos: ProductoKiosko[]): Cotizacion {
  const porId = new Map(productos.map((p) => [p.id, p]));
  const lineas: LineaCotizada[] = [];
  const desconocidos: number[] = [];
  for (const it of unificar(items)) {
    const p = porId.get(it.productoId);
    if (!p) {
      desconocidos.push(it.productoId);
      continue;
    }
    lineas.push({
      productoId: p.id,
      nombre: p.nombre,
      unidad: p.unidad,
      moneda: p.moneda,
      cantidad: it.cantidad,
      precioCents: p.precioCents,
      subtotalCents: subtotalCents(it.cantidad, p.precioCents),
      stockMil: p.stockMil,
      alcanza: alcanza(p, it.cantidad),
    });
  }
  return { lineas, totales: totales(lineas), desconocidos };
}

export async function listarProductos(cuenta: string, db: PrismaClient = prisma): Promise<ProductoKiosko[]> {
  const filas = await db.producto.findMany({ where: { cuenta, activo: true }, orderBy: [{ categoria: "asc" }, { nombre: "asc" }] });
  return filas.map(aProducto);
}

export async function cotizar(cuenta: string, items: ItemCarrito[], db: PrismaClient = prisma): Promise<Cotizacion> {
  return cotizarCon(items, await listarProductos(cuenta, db));
}

export type LineaRechazada = { productoId: number; nombre: string; unidad: string; pedidos: number; disponibles: number; motivo: "stock" | "no_existe" | "cantidad" };

export type Factura = {
  pedidoId: number;
  numero: string;
  fecha: string; // ISO
  canal: Canal;
  lineas: { nombre: string; unidad: string; moneda: string; cantidad: number; precioCents: number; subtotalCents: number }[];
  totales: Total[];
};

export type ResultadoConfirmacion = { ok: true; factura: Factura; rechazadas: LineaRechazada[] } | { ok: false; rechazadas: LineaRechazada[] };

export const numeroOrden = (n: number) => `A-${String(n).padStart(4, "0")}`;

/**
 * Confirma el pedido en UNA transacción:
 * cada línea descuenta existencias con un UPDATE condicional (stock >= cantidad), así dos
 * kioskos de la misma cuenta a la vez nunca las dejan en negativo. La línea que no alcanza se rechaza
 * y el resto sigue. Si no queda ninguna línea, no se crea el pedido.
 * Lo vendido queda anotado como pendiente para descontarlo después en el inventario de ANA.
 */
export async function confirmarPedido(cuenta: string, items: ItemCarrito[], canal: Canal, db: PrismaClient = prisma): Promise<ResultadoConfirmacion> {
  const unificados = unificar(items);
  const intento = () =>
    db.$transaction(async (tx) => {
      const rechazadas: LineaRechazada[] = [];
      const aceptadas: { p: ProductoKiosko; cantidad: number }[] = [];

      for (const it of unificados) {
        const fila = await tx.producto.findFirst({ where: { id: it.productoId, cuenta, activo: true } });
        if (!fila) {
          rechazadas.push({ productoId: it.productoId, nombre: "Producto", unidad: "", pedidos: it.cantidad, disponibles: 0, motivo: "no_existe" });
          continue;
        }
        const p = aProducto(fila);
        if (!cantidadValida(it.cantidad, p.unidad)) {
          rechazadas.push({ productoId: p.id, nombre: p.nombre, unidad: p.unidad, pedidos: it.cantidad, disponibles: p.stockMil ?? 0, motivo: "cantidad" });
          continue;
        }
        if (p.stockMil !== null) {
          const upd = await tx.producto.updateMany({
            where: { id: p.id, cuenta, stockMil: { gte: it.cantidad } },
            data: { stockMil: { decrement: it.cantidad }, pendienteMil: { increment: it.cantidad } },
          });
          if (upd.count === 0) {
            const actual = await tx.producto.findFirst({ where: { id: p.id, cuenta } });
            rechazadas.push({ productoId: p.id, nombre: p.nombre, unidad: p.unidad, pedidos: it.cantidad, disponibles: Math.round(actual?.stockMil ?? 0), motivo: "stock" });
            continue;
          }
        }
        aceptadas.push({ p, cantidad: it.cantidad });
      }

      if (!aceptadas.length) return { ok: false as const, rechazadas };

      const lineas = aceptadas.map(({ p, cantidad }) => ({
        productoId: p.id,
        nombreProducto: p.nombre,
        unidad: p.unidad,
        moneda: p.moneda,
        cantidadMil: cantidad,
        precioCents: p.precioCents,
        subtotalCents: subtotalCents(cantidad, p.precioCents),
      }));
      const ts = totales(lineas);
      const ultimo = await tx.pedido.aggregate({ where: { cuenta }, _max: { numero: true } });
      const pedido = await tx.pedido.create({
        data: { cuenta, numero: (ultimo._max.numero ?? 0) + 1, canal, totales: JSON.stringify(ts), items: { create: lineas } },
      });
      const factura: Factura = {
        pedidoId: pedido.id,
        numero: numeroOrden(pedido.numero),
        fecha: pedido.creadoEn.toISOString(),
        canal,
        lineas: lineas.map((l) => ({ nombre: l.nombreProducto, unidad: l.unidad, moneda: l.moneda, cantidad: l.cantidadMil, precioCents: l.precioCents, subtotalCents: l.subtotalCents })),
        totales: ts,
      };
      return { ok: true as const, factura, rechazadas };
    });

  // Dos pedidos de la misma cuenta a la vez pueden pedir el mismo número de orden: se reintenta.
  let resultado: Awaited<ReturnType<typeof intento>> | undefined;
  for (let i = 0; i < 4 && !resultado; i++) {
    try {
      resultado = await intento();
    } catch (e) {
      const repetido = e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2002" || e.code === "P2034");
      if (!repetido || i === 3) throw e;
    }
  }
  if (resultado!.ok) avisarCambio(cuenta, `pedido ${resultado!.factura.numero}`);
  return resultado!;
}
