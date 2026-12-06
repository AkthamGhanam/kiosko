"use client";
// Personaje 3D del asistente (modelo VRM), para las empresas que lo eligen en vez del orbe.
// Toda la animación es procedural, sin clips externos: respira, parpadea y mira al cliente; saluda con
// la mano al aparecer; al hablar mueve la boca con el volumen real de la voz y gesticula; al escuchar
// se inclina hacia el cliente; al pensar ladea la cabeza. Igual que el orbe, lee `pulso` en cada
// fotograma (sin re-renderizar React) y pasa de un estado a otro sin saltos.
//
// three.js y el modelo pesan: este archivo solo se descarga si la cuenta usa el personaje 3D
// (components/Personaje.tsx). El modelo incluido (public/models/ana.vrm, "Vivi") tiene licencia CC0.
// La empresa puede poner la dirección https de otro .vrm; su servidor debe permitir leerlo desde otra web (CORS).
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from "@pixiv/three-vrm";
import { pulso } from "@/lib/cliente/pulso";
import type { EstadoAsistente } from "@/lib/cliente/tipos";

const MODELO_INCLUIDO = "/models/ana.vrm";
const VISEMAS = ["aa", "ee", "oh", "ih", "aa", "ou", "ee", "oh"] as const;

const suave = (actual: number, objetivo: number, k: number, dt: number) => actual + (objetivo - actual) * (1 - Math.exp(-k * dt));
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

type Pose = Partial<Record<VRMHumanBoneName, [number, number, number]>>;
const HUESOS: VRMHumanBoneName[] = ["hips", "spine", "chest", "neck", "head", "leftUpperArm", "rightUpperArm", "leftLowerArm", "rightLowerArm", "leftHand", "rightHand"];

type Props = {
  estado: EstadoAsistente;
  /** tamaño dentro de su espacio (1 = normal) */
  escala?: number;
  /** dirección de un .vrm propio; vacío = el personaje incluido */
  modelo?: string;
  alCargar?: () => void;
  alFallar?: () => void;
};

export function Avatar({ estado, escala = 1, modelo = "", alCargar, alFallar }: Props) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const estadoRef = useRef(estado);
  estadoRef.current = estado;
  const escalaRef = useRef(escala);
  escalaRef.current = escala;
  const avisos = useRef({ alCargar, alFallar });
  avisos.current = { alCargar, alFallar };

  useEffect(() => {
    const canvas = lienzo.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      avisos.current.alFallar?.(); // equipo sin WebGL: queda el orbe
      return;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const escena = new THREE.Scene();
    const camara = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    // luz de estudio suave: clave cálida, relleno y contraluz
    escena.add(new THREE.HemisphereLight("#fff6ea", "#c9b293", 1.1));
    const clave = new THREE.DirectionalLight("#fff1de", 2.2);
    clave.position.set(1.6, 2.6, 2.4);
    const relleno = new THREE.DirectionalLight("#ffe9d2", 0.8);
    relleno.position.set(-2, 1.6, 1.5);
    const contra = new THREE.DirectionalLight("#ffd9b0", 1.6);
    contra.position.set(0, 2.2, -2.5);
    escena.add(clave, relleno, contra);

    const calma = window.matchMedia("(prefers-reduced-motion: reduce)");
    let vrm: VRM | null = null;
    let cancelado = false;
    let raf = 0;
    let ancho = 0;
    let alto = 0;
    let escalaVista = escalaRef.current;
    const medidas = { cabeza: 1.4, total: 1.6 };
    /** En VRM 0.x los huesos normalizados quedan girados 180°: x y z van con signo opuesto. */
    let signo = 1;

    const encuadrar = () => {
      const caja = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(caja.width));
      const h = Math.max(1, Math.round(caja.height));
      if (w !== ancho || h !== alto) {
        ancho = w;
        alto = h;
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        renderer.setSize(w, h, false);
      }
      const aspecto = w / h;
      const tan = Math.tan(THREE.MathUtils.degToRad(camara.fov / 2));
      // de la coronilla a medio muslo; el borde de abajo se desvanece (ver la máscara del lienzo)
      const arriba = medidas.total + 0.1;
      const abajo = medidas.cabeza * 0.42;
      let dist = (arriba - abajo) / 2 / tan / escalaVista;
      const medioAncho = 0.5; // que quepa el brazo al saludar
      if (dist * tan * aspecto < medioAncho) dist = medioAncho / (tan * aspecto);
      const visto = dist * tan * 2;
      const centroY = arriba - visto / 2;
      camara.aspect = aspecto;
      camara.position.set(0, centroY + 0.04, dist);
      camara.lookAt(0, centroY, 0);
      camara.updateProjectionMatrix();
    };
    const observador = new ResizeObserver(encuadrar);
    observador.observe(canvas);

    const loader = new GLTFLoader();
    loader.setCrossOrigin("anonymous");
    loader.register((parser) => new VRMLoaderPlugin(parser));
    loader.load(
      modelo || MODELO_INCLUIDO,
      (gltf) => {
        const v = gltf.userData.vrm as VRM | undefined;
        if (cancelado || !v) {
          if (v) VRMUtils.deepDispose(v.scene);
          else avisos.current.alFallar?.(); // el archivo no es un personaje VRM
          return;
        }
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        VRMUtils.rotateVRM0(v); // no hace nada en VRM 1.0; corrige modelos 0.x
        signo = v.meta?.metaVersion === "0" ? -1 : 1;
        v.scene.traverse((o) => (o.frustumCulled = false));
        v.scene.updateMatrixWorld(true);
        const cabeza = v.humanoid.getNormalizedBoneNode("head");
        if (cabeza) medidas.cabeza = cabeza.getWorldPosition(new THREE.Vector3()).y;
        medidas.total = new THREE.Box3().setFromObject(v.scene).max.y;
        if (v.lookAt) v.lookAt.target = camara;
        escena.add(v.scene);
        vrm = v;
        encuadrar();
        canvas.style.opacity = "1";
        avisos.current.alCargar?.();
      },
      undefined,
      (err) => {
        if (cancelado) return;
        console.warn("[personaje] no se pudo cargar el modelo 3D:", err);
        avisos.current.alFallar?.();
      },
    );

    // estado de la animación
    let t = 0;
    let anterior = performance.now();
    let nivel = 0;
    let parpadeo = 0;
    let proximoParpadeo = 2;
    let visema = 0;
    let cambioVisema = 0;
    let sonaba = false;
    const pesos: Record<string, number> = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    // cuánto de cada estado hay ahora mismo (0..1): se mezclan, nunca saltan
    const mezcla = { hablando: 0, escuchando: 0, pensando: 0 };

    const pintar = (ahora: number) => {
      raf = requestAnimationFrame(pintar);
      const dt = Math.min(0.05, (ahora - anterior) / 1000);
      anterior = ahora;
      if (!vrm) return;
      const quieto = calma.matches ? 0.3 : 1;
      t += dt;
      if (Math.abs(escalaVista - escalaRef.current) > 0.001) {
        escalaVista = suave(escalaVista, escalaRef.current, 5, dt);
        encuadrar();
      }

      const e = estadoRef.current;
      mezcla.hablando = suave(mezcla.hablando, e === "hablando" ? 1 : 0, 6, dt);
      mezcla.escuchando = suave(mezcla.escuchando, e === "escuchando" ? 1 : 0, 5, dt);
      mezcla.pensando = suave(mezcla.pensando, e === "pensando" ? 1 : 0, 5, dt);
      const fuente = e === "hablando" ? pulso.voz : e === "escuchando" ? pulso.mic : 0;
      nivel = suave(nivel, fuente, fuente > nivel ? 24 : 9, dt);
      const { hablando: H, escuchando: E, pensando: P } = mezcla;

      // --- pose base: brazos abajo, relajada, respirando ---
      const respira = Math.sin(t * 1.6) * quieto;
      const pose: Pose = {
        hips: [0, 0, 0],
        spine: [0.02 + respira * 0.012, Math.sin(t * 0.5) * 0.02 * quieto, 0],
        chest: [respira * 0.018, 0, 0],
        neck: [0, 0, 0],
        head: [Math.sin(t * 0.7) * 0.03 * quieto, Math.sin(t * 0.43) * 0.06 * quieto, Math.sin(t * 0.31) * 0.025 * quieto],
        leftUpperArm: [0.05, 0, -1.22 + respira * 0.015],
        rightUpperArm: [0.05, 0, 1.22 - respira * 0.015],
        leftLowerArm: [0, -0.25, -0.12],
        rightLowerArm: [0, 0.25, 0.12],
        leftHand: [0, 0, -0.1],
        rightHand: [0, 0, 0.1],
      };
      const mezclar = (hueso: VRMHumanBoneName, a: [number, number, number], cuanto: number) => {
        const p = pose[hueso]!;
        pose[hueso] = [p[0] + (a[0] - p[0]) * cuanto, p[1] + (a[1] - p[1]) * cuanto, p[2] + (a[2] - p[2]) * cuanto];
      };

      // hablando: asiente con la voz y acompaña con la mano izquierda
      if (H > 0.01) {
        pose.head![0] += (Math.sin(t * 5.2) * 0.03 + nivel * 0.05) * H * quieto;
        pose.head![1] += Math.sin(t * 1.7) * 0.05 * H * quieto;
        mezclar("leftUpperArm", [0.25 + Math.sin(t * 2.1) * 0.06, 0.15, -1.05], H);
        mezclar("leftLowerArm", [0, -1.1 + Math.sin(t * 3.1) * 0.15 * quieto - nivel * 0.2, -0.1], H);
        mezclar("leftHand", [0, 0, -0.25 + Math.sin(t * 2.7) * 0.1 * quieto], H);
      }
      // escuchando: se inclina hacia el cliente y ladea un poco la cabeza
      if (E > 0.01) {
        pose.spine![0] += 0.07 * E;
        pose.head![0] += (0.05 + nivel * 0.04) * E;
        pose.head![2] += 0.09 * E;
      }
      // pensando: mira hacia arriba y a un lado, con la mano derecha al mentón
      if (P > 0.01) {
        pose.head![0] += -0.1 * P;
        pose.head![1] += (0.22 + Math.sin(t * 1.3) * 0.04 * quieto) * P;
        pose.head![2] += -0.06 * P;
        mezclar("rightUpperArm", [0.55, -0.25, 1.0], P);
        mezclar("rightLowerArm", [0, 0.2, -2.05], P);
      }
      // al aparecer: saludo con la mano derecha
      if (t < 2.4) {
        const sube = easeInOut(clamp01(t / 0.45)) * easeInOut(clamp01((2.4 - t) / 0.5));
        const ola = Math.sin(t * 9) * 0.32;
        mezclar("rightUpperArm", [-0.25, -0.35, 0.15], sube);
        mezclar("rightLowerArm", [0, 0.15, -1.9 + ola], sube);
        mezclar("rightHand", [0, 0, -0.15 + ola * 0.5], sube);
        pose.head![2] += 0.08 * sube;
      }

      for (const nombre of HUESOS) {
        const nodo = vrm.humanoid.getNormalizedBoneNode(nombre);
        const p = pose[nombre];
        if (!nodo || !p) continue;
        nodo.rotation.x = suave(nodo.rotation.x, p[0] * signo, 9, dt);
        nodo.rotation.y = suave(nodo.rotation.y, p[1], 9, dt);
        nodo.rotation.z = suave(nodo.rotation.z, p[2] * signo, 9, dt);
      }

      // --- cara: parpadeo, boca y expresión ---
      const em = vrm.expressionManager;
      if (em) {
        if (t > proximoParpadeo) {
          parpadeo = 1;
          proximoParpadeo = t + (Math.random() < 0.15 ? 0.35 : 2 + Math.random() * 3.5); // doble parpadeo ocasional
        }
        const fase = 1 - parpadeo;
        parpadeo = Math.max(0, parpadeo - dt / 0.16);
        em.setValue("blink", parpadeo > 0 ? Math.sin(fase * Math.PI) : 0);

        // la boca se abre con el volumen real de la voz; la forma (a, e, o...) cambia en cada sílaba
        const suena = e === "hablando" && nivel > 0.12;
        if (suena && (!sonaba || t > cambioVisema)) {
          visema = (visema + 1 + Math.floor(Math.random() * 2)) % VISEMAS.length;
          cambioVisema = t + 0.11 + Math.random() * 0.08;
        }
        sonaba = suena;
        for (const v of Object.keys(pesos)) {
          pesos[v] = suave(pesos[v], suena && VISEMAS[visema] === v ? Math.min(1, 0.25 + nivel * 0.9) : 0, 22, dt);
          em.setValue(v, pesos[v] * 0.85);
        }
        const alegre = t < 2.4 ? 0.55 : 0.3 - 0.1 * H - 0.2 * P;
        em.setValue("happy", suave(em.getValue("happy") ?? 0, alegre, 3, dt));
      }

      vrm.update(dt);
      renderer.render(escena, camara);
    };
    raf = requestAnimationFrame(pintar);

    return () => {
      cancelado = true;
      cancelAnimationFrame(raf);
      observador.disconnect();
      if (vrm) VRMUtils.deepDispose(vrm.scene);
      renderer.dispose();
    };
  }, [modelo]);

  return (
    <canvas
      ref={lienzo}
      aria-hidden
      className="block h-full w-full opacity-0 transition-opacity duration-700"
      style={{ maskImage: "linear-gradient(#000 80%, transparent 99%)", WebkitMaskImage: "linear-gradient(#000 80%, transparent 99%)" }}
    />
  );
}
