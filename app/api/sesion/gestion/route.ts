import { NextResponse } from "next/server";
import { z } from "zod";
import { claveCorrecta } from "@/lib/ana/sesion";
import { abrirGestion, esRespuesta, exigirSesion } from "@/lib/ana/peticion";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Abre el modo gestión: pide la contraseña de la cuenta que tiene la sesión en este kiosko. */
export async function POST(req: Request) {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  const body = z.object({ clave: z.string().min(1).max(200) }).safeParse(await req.json().catch(() => null));
  if (!body.success || !(await claveCorrecta(sesion.correo, body.data.clave))) return NextResponse.json({ error: "La contraseña no coincide." }, { status: 403 });
  await abrirGestion(sesion);
  return NextResponse.json({ ok: true });
}
