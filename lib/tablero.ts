// Pantalla de pedidos (/pedidos): lo que ve el personal del local para preparar y entregar, como las
// pantallas de pedidos de un restaurante de comida rápida. Un pedido pasa por tres estados:
//   confirmado (en preparación) -> listo (para retirar) -> entregado (sale de la pantalla)
// También arma los pedidos en el formato del panel de ANA (Conexiones → Kiosko). Siempre de una sola cuenta.
import { prisma } from "./db";
import { leerTotales, type Total } from "./dinero";
import { avisarCambio } from "./eventos";
import { numeroOrden } from "./pedidos";

export const ESTADOS = ["confirmado", "listo", "entregado"] as const;
export type EstadoPedido = (typeof ESTADOS)[number];

/** Un pedido sin marcar no se queda para siempre en la pantalla: pasadas estas horas deja de mostrarse. */
const HORAS_EN_PANTALLA = 12;

export type PedidoTablero = {
  id: number;
  numero: string;
  estado: EstadoPedido;
  canal: string;
  creadoEn: string;
  totales: Total[];
  /** `cantidad` en milésimas de la unidad del producto */
  items: { nombre: string; unidad: string; cantidad: number }[];
};

const aEstado = (e: string): EstadoPedido => ((ESTADOS as readonly string[]).includes(e) ? (e as EstadoPedido) : "confirmado");

/** Pedidos en preparación y listos para retirar, del más antiguo al más nuevo. */
export async function pedidosDelTablero(cuenta: string): Promise<{ preparando: PedidoTablero[]; listos: PedidoTablero[] }> {
  const desde = new Date(Date.now() - HORAS_EN_PANTALLA * 60 * 60 * 1000);
  const filas = await prisma.pedido.findMany({
    where: { cuenta, creadoEn: { gte: desde }, estado: { in: ["confirmado", "listo"] } },
    orderBy: { id: "asc" },
    take: 80,
    include: { items: true },
  });
  const pedidos = filas.map<PedidoTablero>((p) => ({
    id: p.id,
    numero: numeroOrden(p.numero),
    estado: aEstado(p.estado),
    canal: p.canal,
    creadoEn: p.creadoEn.toISOString(),
    totales: leerTotales(p.totales),
    items: p.items.map((i) => ({ nombre: i.nombreProducto, unidad: i.unidad, cantidad: Math.round(i.cantidadMil) })),
  }));
  return { preparando: pedidos.filter((p) => p.estado === "confirmado"), listos: pedidos.filter((p) => p.estado === "listo") };
}

/** Cambia el estado de un pedido de la cuenta. false si el pedido no es de esa cuenta. */
export async function cambiarEstado(cuenta: string, id: number, estado: EstadoPedido): Promise<boolean> {
  const r = await prisma.pedido.updateMany({ where: { id, cuenta }, data: { estado } });
  if (r.count) avisarCambio(cuenta, `pedido ${estado}`);
  return r.count > 0;
}

/**
 * Pedidos del kiosko como los muestra el panel de ANA: los últimos, cuántos hay en total y lo vendido
 * desde `desde` (el comienzo del día de quien mira el panel, que puede estar en otra zona horaria).
 * Aquí las cantidades van en unidades y los montos en la moneda (no en milésimas ni centavos).
 */
export async function pedidosParaPanel(cuenta: string, desde: Date, limite: number) {
  const [ultimos, total, deHoy] = await Promise.all([
    prisma.pedido.findMany({ where: { cuenta }, orderBy: { id: "desc" }, take: limite, include: { items: true } }),
    prisma.pedido.count({ where: { cuenta } }),
    prisma.pedido.findMany({ where: { cuenta, creadoEn: { gte: desde } }, select: { totales: true, items: { select: { nombreProducto: true, unidad: true, cantidadMil: true } } } }),
  ]);
  const monto = (ts: Total[]) => ts.map((t) => ({ moneda: t.moneda, monto: t.cents / 100 }));
  const ventas = new Map<string, number>();
  const vendidos = new Map<string, { nombre: string; unidad: string; cantidad: number }>();
  for (const p of deHoy) {
    for (const t of leerTotales(p.totales)) ventas.set(t.moneda, (ventas.get(t.moneda) ?? 0) + t.cents);
    for (const i of p.items) {
      const clave = `${i.nombreProducto}|${i.unidad}`;
      const v = vendidos.get(clave) ?? { nombre: i.nombreProducto, unidad: i.unidad, cantidad: 0 };
      v.cantidad += i.cantidadMil / 1000;
      vendidos.set(clave, v);
    }
  }
  return {
    pedidos: ultimos.map((p) => ({
      id: p.id,
      numero: numeroOrden(p.numero),
      fecha: p.creadoEn.toISOString(),
      canal: p.canal,
      estado: aEstado(p.estado),
      lineas: p.items.map((i) => ({ nombre: i.nombreProducto, cantidad: i.cantidadMil / 1000, unidad: i.unidad, moneda: i.moneda, subtotal: i.subtotalCents / 100 })),
      totales: monto(leerTotales(p.totales)),
    })),
    total,
    hoy: {
      pedidos: deHoy.length,
      ventas: monto([...ventas.entries()].map(([moneda, cents]) => ({ moneda, cents }))),
      mas_vendidos: [...vendidos.values()].sort((a, b) => b.cantidad - a.cantidad).slice(0, 5),
    },
  };
}
