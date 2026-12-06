// Imagen de fondo que la empresa subió para su kiosko. Solo la de la cuenta con la sesión abierta.
import { NextResponse } from "next/server";
import { esRespuesta, exigirSesion } from "@/lib/ana/peticion";
import { imagenDeFondo } from "@/lib/personalizacionServidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  const img = await imagenDeFondo(sesion.cuenta);
  if (!img) return NextResponse.json({ error: "Sin imagen" }, { status: 404 });
  // la dirección lleva la versión (?v=), así que se puede guardar en caché: una imagen nueva trae otra dirección
  return new Response(img.datos, { headers: { "Content-Type": img.tipo, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
