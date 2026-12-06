import type { Total } from "../dinero";
import type { Perfil } from "../ana/perfil";
import type { Personalizacion } from "../personalizacion";

export type { Perfil, Personalizacion, Total };

export type ProductoCliente = {
  id: number;
  nombre: string;
  categoria: string;
  descripcion: string;
  unidad: string;
  moneda: string;
  precioCents: number;
  /** existencias en milésimas de unidad; null = sin control de existencias */
  stockMil: number | null;
};

/** `cantidad` en milésimas de la unidad del producto. */
export type ItemCarrito = { productoId: number; cantidad: number };

export type FacturaCliente = {
  pedidoId: number;
  numero: string;
  fecha: string;
  canal: string;
  lineas: { nombre: string; unidad: string; moneda: string; cantidad: number; precioCents: number; subtotalCents: number }[];
  totales: Total[];
};

export type Mensaje = { id: number; rol: "cliente" | "asistente"; texto: string };

/** Lo que está haciendo el asistente: de aquí salen el movimiento del orbe y el texto de estado. */
export type EstadoAsistente = "reposo" | "escuchando" | "pensando" | "hablando";
export type Fase = "pedido" | "factura";
/** cargando: se está averiguando si hay sesión · acceso: hay que iniciar sesión · kiosko: atendiendo */
export type Pantalla = "cargando" | "acceso" | "kiosko";

export type ConfigVoz = { tts: "elevenlabs" | "navegador"; stt: "elevenlabs" | "groq" | "navegador" };

export type DatosCuenta = {
  correo: string;
  perfil: Perfil;
  /** cómo personalizó la empresa su kiosko en el panel de ANA */
  personalizacion: Personalizacion;
  conectado: boolean;
  sinInventario: boolean;
  productos: ProductoCliente[];
  voz: ConfigVoz;
};

export type RespuestaAsistente = {
  respuesta: string;
  carrito: ItemCarrito[];
  esperandoConfirmacion: boolean;
  factura?: FacturaCliente;
  rechazadas?: { nombre: string; unidad: string; pedidos: number; disponibles: number }[];
  proveedor: string;
  /** productos que el asistente recomendó y espera que el cliente acepte */
  sugerencia?: ItemCarrito[];
  /** no entendió o el producto es ambiguo: se muestra el menú */
  abrirMenu?: boolean;
  categoriaMenu?: string;
};
