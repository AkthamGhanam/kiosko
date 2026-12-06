"use client";
// La presencia del asistente en pantalla, según lo que la empresa eligió para su kiosko:
// el orbe de partículas (con su color y tamaño), un personaje 3D o nada (solo el fondo).
// El personaje 3D pesa más: se descarga solo si la cuenta lo usa y, mientras llega o si falla, queda el orbe.
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useKiosko } from "@/lib/cliente/store";
import { ESCALA_PERSONAJE } from "@/lib/personalizacion";
import type { EstadoAsistente } from "@/lib/cliente/tipos";
import { Orbe } from "./orbe/Orbe";

const Avatar = dynamic(() => import("./avatar/Avatar").then((m) => m.Avatar), { ssr: false });

/** `neutro`: el orbe de siempre, sin mirar la cuenta (pantalla de carga, antes de saber quién es). */
export function Personaje({ estado, neutro = false }: { estado: EstadoAsistente; neutro?: boolean }) {
  const p = useKiosko((e) => e.personalizacion.personaje);
  const [avatar, setAvatar] = useState<"cargando" | "listo" | "fallo">("cargando");
  useEffect(() => setAvatar("cargando"), [p.modelo, p.tipo]);

  if (neutro) return <Orbe estado={estado} />;
  if (p.tipo === "ninguno") return null;
  const escala = ESCALA_PERSONAJE[p.tamano];
  if (p.tipo === "avatar" && avatar !== "fallo") {
    return (
      <>
        {avatar === "cargando" && <Orbe estado="pensando" escala={escala * 0.6} className="absolute inset-0 opacity-60" />}
        <Avatar estado={estado} escala={escala} modelo={p.modelo} alCargar={() => setAvatar("listo")} alFallar={() => setAvatar("fallo")} />
      </>
    );
  }
  return <Orbe estado={estado} escala={escala} />;
}
