import { z } from "zod";
import { MAX_CANTIDAD } from "./unidades";

/** `cantidad` va en milésimas de la unidad del producto (ver lib/unidades.ts). */
export const ItemCarrito = z.object({
  productoId: z.number().int().positive(),
  cantidad: z.number().int().min(1).max(MAX_CANTIDAD),
});
export type ItemCarrito = z.infer<typeof ItemCarrito>;

export const Carrito = z.array(ItemCarrito).max(60);

export const Canal = z.enum(["voz", "texto", "tactil"]);
export type Canal = z.infer<typeof Canal>;

export const ConfirmarPedidoBody = z.object({
  items: Carrito.min(1),
  canal: Canal.default("tactil"),
});

export const MensajeChat = z.object({
  rol: z.enum(["cliente", "asistente"]),
  texto: z.string().max(2000),
});

export const AsistenteBody = z.object({
  mensaje: z.string().min(1).max(1000),
  historial: z.array(MensajeChat).max(30).default([]),
  carrito: Carrito.default([]),
  /** true si el asistente ya pidió confirmación y espera un "sí" */
  esperandoConfirmacion: z.boolean().default(false),
  /** productos que el asistente recomendó y espera que el cliente acepte */
  sugerencia: Carrito.default([]),
  canal: Canal.default("texto"),
});
export type AsistenteBody = z.infer<typeof AsistenteBody>;

export const LoginBody = z.object({
  correo: z.string().trim().email().max(200),
  clave: z.string().min(1).max(200),
});
