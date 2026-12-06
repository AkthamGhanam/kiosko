// Guarda y lee la personalización del kiosko de cada cuenta en la base del kiosko. La escribe el
// panel de ANA (rutas /api/panel, con el token de la cuenta) y la lee el kiosko en cada petición,
// así un cambio hecho en el panel se ve en la pantalla del local en el siguiente refresco.
import { createHash } from "node:crypto";
import { prisma } from "./db";
import { avisarCambio } from "./eventos";
import { normalizar, personalizacionGuardada, type Personalizacion } from "./personalizacion";

export const MAX_BYTES_IMAGEN = 1_500_000;
const USO_FONDO = "fondo";

export async function leerPersonalizacion(cuenta: string): Promise<Personalizacion> {
  const fila = await prisma.cuenta.findUnique({ where: { clave: cuenta }, select: { personalizacion: true } });
  return personalizacionGuardada(fila?.personalizacion);
}

type Imagen = { tipo: string; datos: Uint8Array<ArrayBuffer> };

/** "data:image/jpeg;base64,..." -> bytes, comprobando que de verdad sea una imagen de las admitidas. */
export function imagenDesdeDataUrl(dataUrl: string): Imagen | "formato" | "tamano" {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!m) return "formato";
  const datos = new Uint8Array(Buffer.from(m[2], "base64"));
  if (datos.length > MAX_BYTES_IMAGEN) return "tamano";
  const empieza = (...bytes: number[]) => bytes.every((b, i) => datos[i] === b);
  const real = empieza(0xff, 0xd8, 0xff) ? "image/jpeg" : empieza(0x89, 0x50, 0x4e, 0x47) ? "image/png" : empieza(0x52, 0x49, 0x46, 0x46) && datos[8] === 0x57 && datos[9] === 0x45 ? "image/webp" : null;
  if (!real) return "formato";
  return { tipo: real, datos };
}

export type ResultadoGuardar = { ok: true; personalizacion: Personalizacion } | { ok: false; error: string };

/**
 * Guarda lo que la empresa eligió. `imagen`: un data URL para cambiar la imagen de fondo, null para
 * quitarla, undefined para dejar la que haya. La versión de la imagen la pone el servidor.
 */
export async function guardarPersonalizacion(cuenta: string, valor: unknown, imagen?: string | null): Promise<ResultadoGuardar> {
  const p = normalizar(valor);
  let version = (await prisma.imagenCuenta.findUnique({ where: { cuenta_uso: { cuenta, uso: USO_FONDO } }, select: { version: true } }))?.version ?? "";
  if (imagen === null) {
    await prisma.imagenCuenta.deleteMany({ where: { cuenta, uso: USO_FONDO } });
    version = "";
  } else if (typeof imagen === "string") {
    const img = imagenDesdeDataUrl(imagen);
    if (img === "formato") return { ok: false, error: "La imagen debe ser JPG, PNG o WebP." };
    if (img === "tamano") return { ok: false, error: "La imagen pesa demasiado. Usa una de menos de 1,5 MB." };
    version = createHash("sha256").update(img.datos).digest("hex").slice(0, 16);
    await prisma.imagenCuenta.upsert({
      where: { cuenta_uso: { cuenta, uso: USO_FONDO } },
      create: { cuenta, uso: USO_FONDO, tipo: img.tipo, datos: img.datos, version },
      update: { tipo: img.tipo, datos: img.datos, version },
    });
  }
  p.fondo.imagen = version;
  p.actualizado = new Date().toISOString();
  const json = JSON.stringify(p);
  await prisma.cuenta.upsert({ where: { clave: cuenta }, create: { clave: cuenta, personalizacion: json }, update: { personalizacion: json } });
  avisarCambio(cuenta, "personalizacion");
  return { ok: true, personalizacion: p };
}

/** Imagen de fondo de la cuenta, o null si no subió ninguna. */
export async function imagenDeFondo(cuenta: string) {
  return prisma.imagenCuenta.findUnique({ where: { cuenta_uso: { cuenta, uso: USO_FONDO } } });
}
