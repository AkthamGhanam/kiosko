"use client";
// Textos fijos de la pantalla en el idioma de la cuenta. Lo que dice el asistente no está aquí:
// sale del modelo o de lib/ana/perfil.ts.
import { useKiosko } from "./store";

const ES = {
  empezar: "Toca para empezar",
  escuchando: "Escuchando",
  pensando: "Un momento",
  sinDatos: "Sin conexión · datos de la última sincronización",
  sinProductos: "Esta cuenta todavía no tiene productos en su inventario.",
  menu: "Menú",
  verMenu: "Ver menú",
  tocaProducto: "Toca un producto para agregarlo",
  todo: "Todo",
  agotado: "Agotado",
  quedan: "Quedan",
  cerrar: "Cerrar",
  hablar: "Toca para hablar",
  escuchandoPista: "Escuchando…",
  momentoPista: "Un momento…",
  dejarDeEscuchar: "Dejar de escuchar",
  cancelar: "Cancelar",
  agregar: "Agregar al pedido",
  disponible: "disponible",
  soloQuedan: "Solo quedan",
  menos: "Menos",
  mas: "Más",
  pedidoVacio: "El pedido aparecerá aquí",
  total: "Total",
  confirmar: "Confirmar",
  recomendacion: "Recomendación",
  agregarTodo: "Agregar todo",
  noGracias: "No, gracias",
  comprobante: "Comprobante de pedido",
  orden: "Orden",
  producto: "Producto",
  cantidad: "Cantidad",
  precio: "Precio",
  subtotal: "Subtotal",
  desliza: "desliza para ver todos",
  productos: "productos",
  pagarEnCaja: "Muestra este número de orden en la caja para pagar y retirar.",
  nuevoPedido: "Nuevo pedido",
};

export type Textos = typeof ES;

const EN: Textos = {
  empezar: "Tap to start",
  escuchando: "Listening",
  pensando: "One moment",
  sinDatos: "Offline · showing the last synced data",
  sinProductos: "This account has no products in its inventory yet.",
  menu: "Menu",
  verMenu: "Menu",
  tocaProducto: "Tap a product to add it",
  todo: "All",
  agotado: "Sold out",
  quedan: "Left:",
  cerrar: "Close",
  hablar: "Tap to talk",
  escuchandoPista: "Listening…",
  momentoPista: "One moment…",
  dejarDeEscuchar: "Stop listening",
  cancelar: "Cancel",
  agregar: "Add to order",
  disponible: "available",
  soloQuedan: "Only left:",
  menos: "Less",
  mas: "More",
  pedidoVacio: "Your order will appear here",
  total: "Total",
  confirmar: "Confirm",
  recomendacion: "Recommended",
  agregarTodo: "Add all",
  noGracias: "No, thanks",
  comprobante: "Order receipt",
  orden: "Order",
  producto: "Item",
  cantidad: "Qty",
  precio: "Price",
  subtotal: "Subtotal",
  desliza: "scroll to see all",
  productos: "items",
  pagarEnCaja: "Show this order number at the counter to pay and pick up.",
  nuevoPedido: "New order",
};

const PT: Textos = {
  empezar: "Toque para começar",
  escuchando: "Ouvindo",
  pensando: "Um momento",
  sinDatos: "Sem conexão · dados da última sincronização",
  sinProductos: "Esta conta ainda não tem produtos no inventário.",
  menu: "Menu",
  verMenu: "Ver menu",
  tocaProducto: "Toque em um produto para adicionar",
  todo: "Tudo",
  agotado: "Esgotado",
  quedan: "Restam",
  cerrar: "Fechar",
  hablar: "Toque para falar",
  escuchandoPista: "Ouvindo…",
  momentoPista: "Um momento…",
  dejarDeEscuchar: "Parar de ouvir",
  cancelar: "Cancelar",
  agregar: "Adicionar ao pedido",
  disponible: "disponível",
  soloQuedan: "Restam apenas",
  menos: "Menos",
  mas: "Mais",
  pedidoVacio: "O pedido aparecerá aqui",
  total: "Total",
  confirmar: "Confirmar",
  recomendacion: "Recomendação",
  agregarTodo: "Adicionar tudo",
  noGracias: "Não, obrigado",
  comprobante: "Comprovante do pedido",
  orden: "Pedido",
  producto: "Produto",
  cantidad: "Qtd.",
  precio: "Preço",
  subtotal: "Subtotal",
  desliza: "deslize para ver todos",
  productos: "produtos",
  pagarEnCaja: "Mostre este número no caixa para pagar e retirar.",
  nuevoPedido: "Novo pedido",
};

const TODOS: Record<string, Textos> = { es: ES, en: EN, pt: PT };

export function textosDe(idioma: string): Textos {
  if (idioma === "auto" && typeof navigator !== "undefined") return TODOS[navigator.language.slice(0, 2).toLowerCase()] ?? ES;
  return TODOS[idioma] ?? ES;
}

export function useTextos(): Textos {
  return textosDe(useKiosko((e) => e.perfil.idioma));
}

/** Región para fechas y números en pantalla. */
export function useRegion(): string {
  const idioma = useKiosko((e) => e.perfil.idioma);
  return idioma === "auto" ? (typeof navigator !== "undefined" ? navigator.language : "es") : idioma;
}
