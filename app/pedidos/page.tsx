import { PantallaPedidos } from "@/components/pedidos/PantallaPedidos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pedidos" };

/** Pantalla solo de pedidos para el local: en preparación y listos para retirar. */
export default function Pedidos() {
  return <PantallaPedidos />;
}
