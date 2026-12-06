import { NextResponse } from "next/server";
import { z } from "zod";
import { listarProductos } from "@/lib/pedidos";
import { esRespuesta, exigirSesion } from "@/lib/ana/peticion";
import { sincronizar } from "@/lib/ana/sincronizar";
import { turnoAsesora } from "@/lib/asesora/agente";
import { armarVista } from "@/lib/asesora/catalogo";
import { aVista } from "@/lib/asesora/desdeKiosko";
import { VISTA_CERRADA } from "@/lib/asesora/tipos";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function datosCuenta() {
  const sesion = await exigirSesion();
  if (esRespuesta(sesion)) return sesion;
  const { perfil } = await sincronizar(sesion);
  const catalogo = (await listarProductos(sesion.cuenta)).filter((p) => p.precioCents > 0).map(aVista);
  return { perfil, catalogo };
}

/** Lo que la escena necesita de la cuenta: nombre de la asesora, idioma y catálogo. */
export async function GET() {
  const d = await datosCuenta();
  if (esRespuesta(d)) return d;
  return NextResponse.json({ asesora: d.perfil.asistente, empresa: d.perfil.empresa, idioma: d.perfil.idioma === "auto" ? "es" : d.perfil.idioma, catalogo: d.catalogo });
}

const texto = z.string().trim().max(120);
const Body = z.object({
  mensaje: z.string().trim().min(1).max(600),
  historial: z.array(z.object({ rol: z.enum(["cliente", "asesora"]), texto: z.string().max(600) })).max(30).default([]),
  // la vista llega del navegador: solo se aceptan sus filtros, página y foco, y se recalcula aquí
  vista: z
    .object({
      abierto: z.boolean(),
      filtros: z
        .object({
          busqueda: texto.optional(),
          categoria: texto.optional(),
          atributos: z.array(texto).max(6).optional(),
          precioMinCents: z.number().int().nonnegative().optional(),
          precioMaxCents: z.number().int().nonnegative().optional(),
          orden: z.enum(["relevancia", "precio_asc", "precio_desc"]).optional(),
        })
        .default({}),
      pagina: z.number().int().min(0).max(500).default(0),
      foco: z.string().max(80).nullable().default(null),
    })
    .passthrough()
    .default({ abierto: false, filtros: {}, pagina: 0, foco: null }),
});

/** Un turno de conversación: lo que dijo el cliente → lo que dice la asesora y cómo queda la pantalla. */
export async function POST(req: Request) {
  const d = await datosCuenta();
  if (esRespuesta(d)) return d;
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return NextResponse.json({ error: "Mensaje inválido" }, { status: 400 });
  const { vista } = b.data;
  const actual = vista.abierto ? armarVista(d.catalogo, vista.filtros, vista.pagina, vista.foco) : VISTA_CERRADA;
  const r = await turnoAsesora(b.data.mensaje, b.data.historial, actual, d);
  return NextResponse.json(r);
}
