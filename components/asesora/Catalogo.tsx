"use client";
// Catálogo flotante. Las tarjetas son DOM anclado a puntos 3D (drei <Html> sin transform): el texto
// se rasteriza nítido a 4K, se lee con lector de pantalla y sigue el mismo sistema de coordenadas que
// la asesora (así puede señalarlas). No hay nada clicable: pointer-events desactivado.
import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { formatoDinero } from "@/lib/dinero";
import { useAsesora } from "@/lib/asesora/maquina";
import { useDatos } from "@/lib/asesora/orquestador";
import { POR_PAGINA, type ProductoVista } from "@/lib/asesora/tipos";
import { CAMARA, posPista, posTarjeta } from "./disposicion";

const SALIDA_MS = 320;

export function Catalogo() {
  const vista = useAsesora((s) => s.vista);
  const catalogo = useDatos((d) => d.catalogo);
  const { viewport, camera } = useThree();
  const { width: ancho, height: alto } = viewport.getCurrentViewport(camera, new THREE.Vector3(0, CAMARA.mira, 0));

  // al cerrar, las tarjetas se quedan montadas el tiempo de la animación de salida
  const [mostradas, setMostradas] = useState<{ ids: string[]; clave: string; saliendo: boolean }>({ ids: [], clave: "", saliendo: false });
  const clave = `${vista.pagina}:${vista.visibles.join(",")}`;
  useEffect(() => {
    if (vista.abierto) {
      setMostradas({ ids: vista.visibles, clave, saliendo: false });
      return;
    }
    setMostradas((m) => ({ ...m, saliendo: true }));
    const t = setTimeout(() => setMostradas({ ids: [], clave: "", saliendo: false }), SALIDA_MS);
    return () => clearTimeout(t);
  }, [vista.abierto, clave]); // eslint-disable-line react-hooks/exhaustive-deps

  const porId = new Map(catalogo.map((p) => [p.id, p]));
  const hayMas = (vista.pagina + 1) * POR_PAGINA < vista.total;
  // ejemplo de filtro sacado de lo que hay en pantalla: el cliente aprende qué puede pedir (significante)
  const rasgo = mostradas.ids.map((id) => porId.get(id)?.atributos[0]).find(Boolean);
  const ejemplo = rasgo && !vista.filtros.atributos?.length ? `«solo ${rasgo}»` : "«los más baratos»";

  return (
    <group>
      {mostradas.ids.length > 0 && (
        <Html position={posPista(ancho, alto)} center zIndexRange={[20, 10]} pointerEvents="none">
          <div className={`as-pista ${mostradas.saliendo ? "as-sale" : ""}`} aria-hidden>
            {vista.total > mostradas.ids.length ? `${mostradas.ids.length} de ${vista.total}` : `${vista.total} ${vista.total === 1 ? "opción" : "opciones"}`}
            <span> · di «el 2», {ejemplo}
              {hayMas ? ", «más»" : ""} o «cierra»</span>
          </div>
        </Html>
      )}
      {mostradas.ids.map((id, i) => {
        const p = porId.get(id);
        if (!p) return null;
        return (
          <Tarjeta
            key={`${mostradas.clave}-${id}`}
            p={p}
            i={i}
            posicion={posTarjeta(ancho, alto, i)}
            foco={vista.foco === id}
            hayFoco={vista.foco != null}
            saliendo={mostradas.saliendo}
          />
        );
      })}
    </group>
  );
}

function Tarjeta(props: { p: ProductoVista; i: number; posicion: [number, number, number]; foco: boolean; hayFoco: boolean; saliendo: boolean }) {
  const { p, i, posicion, foco, hayFoco, saliendo } = props;
  const g = useRef<THREE.Group>(null);
  // flotación sutil y desfasada: da profundidad sin distraer (amplitud ~4 px a 1080p)
  useFrame(({ clock }) => {
    if (g.current) g.current.position.y = posicion[1] + Math.sin(clock.elapsedTime * 0.9 + i * 1.3) * 0.006;
  });
  const estado = saliendo ? "as-sale" : foco ? "as-foco" : hayFoco ? "as-atenuada" : "";
  return (
    <group ref={g} position={posicion}>
      <Html center zIndexRange={[20, 10]} pointerEvents="none">
        <article className={`as-tarjeta ${estado}`} style={{ animationDelay: `${i * 70}ms` }} aria-label={`${i + 1}. ${p.nombre}, ${formatoDinero(p.precioCents, p.moneda)}`}>
          <div className="as-numero" aria-hidden>
            {i + 1}
          </div>
          <div className="as-muestra" style={{ background: p.imagen ? `center/cover url(${p.imagen})` : muestra(p.muestra) }} aria-hidden />
          <div className="as-texto">
            <p className="as-categoria">{[p.categoria, ...p.atributos.slice(0, 1)].filter(Boolean).join(" · ")}</p>
            <h3 className="as-nombre">{p.nombre}</h3>
            <p className="as-desc">{p.descripcion.split(".")[0]}</p>
          </div>
          <p className="as-precio">{formatoDinero(p.precioCents, p.moneda)}</p>
        </article>
      </Html>
    </group>
  );
}

/** Sin foto: un volumen suave con el color del producto (placeholder honesto, no una foto falsa). */
function muestra(color = "#c9c4bc") {
  return `radial-gradient(circle at 35% 30%, rgba(255,255,255,.55), transparent 45%), radial-gradient(circle at 50% 60%, ${color} 0 52%, transparent 53%), #e8e3dc`;
}
