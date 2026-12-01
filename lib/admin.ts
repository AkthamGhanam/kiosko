// Lo que ve la empresa en /admin: sus pedidos del kiosko, lo vendido hoy y su catálogo. Siempre de una sola cuenta.
import { prisma } from "./db";
import { aProducto, numeroOrden } from "./pedidos";
import { leerTotales, type Total } from "./dinero";

export async function obtenerResumen(cuenta: string) {
  const inicioDia = new Date();
  inicioDia.setHours(0, 0, 0, 0);
  const [productos, pedidos, deHoy, noEntendidas, sinDescontar, datos] = await Promise.all([
    prisma.producto.findMany({ where: { cuenta, activo: true }, orderBy: [{ categoria: "asc" }, { nombre: "asc" }] }),
    prisma.pedido.findMany({ where: { cuenta }, orderBy: { id: "desc" }, take: 25, include: { items: true } }),
    prisma.pedido.findMany({ where: { cuenta, creadoEn: { gte: inicioDia } }, select: { totales: true } }),
    prisma.consultaNoEntendida.findMany({ where: { cuenta }, orderBy: { id: "desc" }, take: 100 }),
    prisma.producto.count({ where: { cuenta, pendienteMil: { gt: 0 } } }),
    prisma.cuenta.findUnique({ where: { clave: cuenta }, select: { sincronizadoEn: true } }),
  ]);
  const ventas = new Map<string, number>();
  for (const p of deHoy) for (const t of leerTotales(p.totales)) ventas.set(t.moneda, (ventas.get(t.moneda) ?? 0) + t.cents);
  return {
    productos: productos.map(aProducto),
    pedidos: pedidos.map((p) => ({
      id: p.id,
      numero: numeroOrden(p.numero),
      canal: p.canal,
      creadoEn: p.creadoEn.toISOString(),
      totales: leerTotales(p.totales),
      items: p.items.map((i) => ({ nombre: i.nombreProducto, unidad: i.unidad, cantidad: Math.round(i.cantidadMil) })),
    })),
    hoy: { pedidos: deHoy.length, ventas: [...ventas.entries()].map(([moneda, cents]) => ({ moneda, cents })) as Total[] },
    noEntendidas: noEntendidas.map((c) => ({ id: c.id, texto: c.texto, respuesta: c.respuesta, motivo: c.motivo, creadoEn: c.creadoEn.toISOString() })),
    /** productos con ventas del kiosko que todavía no se descontaron en el inventario de ANA */
    sinDescontar,
    sincronizadoEn: datos?.sincronizadoEn?.toISOString() ?? null,
  };
}

export type Resumen = Awaited<ReturnType<typeof obtenerResumen>>;

/** Guarda una frase que el asistente no entendió, para revisarla. Nunca rompe la respuesta. */
export async function registrarNoEntendida(cuenta: string, texto: string, respuesta: string, motivo: string, canal: string) {
  try {
    await prisma.consultaNoEntendida.create({ data: { cuenta, texto: texto.slice(0, 500), respuesta: respuesta.slice(0, 500), motivo, canal } });
  } catch (e) {
    console.warn("[asistente] no se pudo guardar la frase no entendida", e);
  }
}
