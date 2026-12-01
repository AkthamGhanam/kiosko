import { NextResponse, after } from "next/server";
import { ConfirmarPedidoBody } from "@/lib/esquemas";
import { confirmarPedido } from "@/lib/pedidos";
import { formatoTotales } from "@/lib/dinero";
import { frases } from "@/lib/ana/perfil";
import { esRespuesta, exigirSesion } from "@/lib/ana/peticion";
import { descontarEnAna, sincronizar } from "@/lib/ana/sincronizar";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Confirma un pedido tocado en pantalla (botón Confirmar). */
export async function POST(req: Request) {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  const body = ConfirmarPedidoBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Pedido inválido", detalle: body.error.flatten() }, { status: 400 });
  const { perfil } = await sincronizar(sesion);
  const r = await confirmarPedido(sesion.cuenta, body.data.items, body.data.canal);
  if (!r.ok) return NextResponse.json(r, { status: 409 });
  after(() => descontarEnAna(sesion).catch(() => 0));
  return NextResponse.json({ ...r, frase: frases(perfil).total(formatoTotales(r.factura.totales)) });
}
