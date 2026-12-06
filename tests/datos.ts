// Datos de prueba: dos empresas distintas, cada una con su ficha y su inventario, tal como
// llegarían desde ANA. Son las mismas cuentas de ejemplo de scripts/ana-simulada.mjs.
import { PrismaClient } from "@prisma/client";
import { cuentasDeEjemplo } from "../scripts/ana-simulada.mjs";
import { productosDe } from "@/lib/ana/cliente";
import { perfilDesdeFicha } from "@/lib/ana/perfil";
import { aplicarInventario } from "@/lib/ana/sincronizar";
import { listarProductos } from "@/lib/pedidos";

export const db = new PrismaClient();
const ejemplo = cuentasDeEjemplo();

export const ESPECIAS = "cuenta_esp02";
export const CAFE = "cuenta_cafe01";
export const perfilEspecias = perfilDesdeFicha(ejemplo["especias@demo.test"].ficha);
export const perfilCafe = perfilDesdeFicha(ejemplo["cafe@demo.test"].ficha);

export async function vaciar() {
  await db.itemPedido.deleteMany();
  await db.pedido.deleteMany();
  await db.consultaNoEntendida.deleteMany();
  await db.producto.deleteMany();
  await db.imagenCuenta.deleteMany();
  await db.cuenta.deleteMany();
}

/** Deja la base con las dos cuentas de ejemplo recién sincronizadas. */
export async function sembrar() {
  await vaciar();
  await aplicarInventario(ESPECIAS, productosDe({ companies: [{ inventory: ejemplo["especias@demo.test"].inventario! }] }));
  await aplicarInventario(CAFE, productosDe({ companies: [{ inventory: ejemplo["cafe@demo.test"].inventario! }] }));
}

export const productosDeLaCuenta = (cuenta: string) => listarProductos(cuenta, db);

export async function producto(cuenta: string, nombre: string) {
  return db.producto.findFirstOrThrow({ where: { cuenta, nombre } });
}
export const stock = async (cuenta: string, nombre: string) => (await producto(cuenta, nombre)).stockMil;
