// Cambia el estado de un pedido desde la pantalla de pedidos: listo para retirar, entregado o de vuelta a preparación.
import { NextResponse } from "next/server";
import { z } from "zod";
import { esRespuesta, exigirSesion } from "@/lib/ana/peticion";
import { ESTADOS, cambiarEstado } from "@/lib/tablero";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  const id = Number((await params).id);
  const body = z.object({ estado: z.enum(ESTADOS) }).safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(id) || id <= 0 || !body.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  // solo dentro de la cuenta de la sesión: el pedido de otra cuenta "no existe"
  if (!(await cambiarEstado(sesion.cuenta, id, body.data.estado))) return NextResponse.json({ error: "Ese pedido no existe" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
