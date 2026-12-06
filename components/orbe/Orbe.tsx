"use client";
// El orbe: la presencia del asistente en pantalla. Una esfera de partículas que respira en reposo,
// se recoge y vibra con la voz del cliente al escuchar, gira con una banda de luz al pensar y se
// expande con cada sílaba al hablar. No lleva colores ni marcas de nadie: es luz sobre fondo oscuro.
//
// Se dibuja en un <canvas> 2D sin librerías. Todos los cambios de estado son transiciones suaves:
// cada parámetro persigue a su objetivo, nunca salta. Lee `pulso` (volumen de la voz y del micrófono)
// en cada fotograma, sin re-renderizar React.
import { useEffect, useRef } from "react";
import { pulso } from "@/lib/cliente/pulso";
import type { EstadoAsistente } from "@/lib/cliente/tipos";

type Parametros = {
  /** velocidad de giro (rad/s) */
  giro: number;
  /** cuánto ondula la superficie por sí sola */
  onda: number;
  /** velocidad a la que fluye esa ondulación */
  flujo: number;
  /** tamaño de la esfera (1 = normal) */
  radio: number;
  brillo: number;
  /** banda de luz que recorre la esfera de polo a polo (pensando) */
  banda: number;
  /** cuánto empuja la voz hacia afuera (hablando) */
  empuje: number;
  /** cuánto vibra con el micrófono (escuchando) */
  eco: number;
};

const OBJETIVOS: Record<EstadoAsistente, Parametros> = {
  reposo: { giro: 0.1, onda: 0.045, flujo: 0.32, radio: 1, brillo: 0.78, banda: 0, empuje: 0, eco: 0 },
  escuchando: { giro: 0.05, onda: 0.022, flujo: 0.55, radio: 0.9, brillo: 1, banda: 0, empuje: 0, eco: 1 },
  pensando: { giro: 0.62, onda: 0.05, flujo: 1.25, radio: 0.95, brillo: 0.86, banda: 1, empuje: 0, eco: 0 },
  hablando: { giro: 0.16, onda: 0.05, flujo: 0.85, radio: 1.02, brillo: 1, banda: 0, empuje: 1, eco: 0 },
};

const PUNTOS = 1500;
const NUCLEO = 260;
const POLVO = 110;
const TONOS = 10; // niveles de transparencia: los puntos se agrupan para pintar pocas veces
const AUREO = Math.PI * (3 - Math.sqrt(5));

type Nube = { x: Float32Array; y: Float32Array; z: Float32Array; fase: Float32Array; tam: Float32Array; capa: Float32Array; total: number };

/**
 * Tres capas: la superficie (puntos repartidos de forma pareja con una espiral de Fibonacci, un poco
 * desordenados para que no se vea como una malla), un núcleo tenue adentro que da profundidad y un
 * halo de polvo alrededor.
 */
function crearNube(): Nube {
  const n = PUNTOS + NUCLEO + POLVO;
  const nube: Nube = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), fase: new Float32Array(n), tam: new Float32Array(n), capa: new Float32Array(n), total: n };
  // números "al azar" repetibles: el orbe se ve igual en cada carga
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;
  const capas = [
    { cuantos: PUNTOS, giro: 0, desorden: 0.045, radio: () => 1, tam: () => 0.7 + azar() * 0.7 },
    { cuantos: NUCLEO, giro: 0.9, desorden: 0.2, radio: () => 0.42 + azar() * 0.2, tam: () => 0.5 + azar() * 0.4 },
    { cuantos: POLVO, giro: 1.7, desorden: 0.1, radio: () => 1.28 + azar() * 0.42, tam: () => 0.5 + azar() * 0.5 },
  ];
  let i = 0;
  for (const capa of capas) {
    for (let k = 0; k < capa.cuantos; k++, i++) {
      const y0 = 1 - (2 * (k + 0.5)) / capa.cuantos;
      const r0 = Math.sqrt(1 - y0 * y0);
      const a = k * AUREO + capa.giro;
      // se desordena un poco y se vuelve a llevar a la esfera
      const x = Math.cos(a) * r0 + (azar() - 0.5) * capa.desorden;
      const y = y0 + (azar() - 0.5) * capa.desorden;
      const z = Math.sin(a) * r0 + (azar() - 0.5) * capa.desorden;
      const largo = Math.hypot(x, y, z) || 1;
      nube.x[i] = x / largo;
      nube.y[i] = y / largo;
      nube.z[i] = z / largo;
      nube.fase[i] = azar() * Math.PI * 2;
      nube.tam[i] = capa.tam();
      nube.capa[i] = capa.radio();
    }
  }
  return nube;
}

const acercar = (actual: number, objetivo: number, rapidez: number, dt: number) => actual + (objetivo - actual) * (1 - Math.exp(-rapidez * dt));

/**
 * `escala`: tamaño dentro de su espacio (1 = normal). El color sale de --color-orbe, que la empresa
 * puede cambiar en su panel; se vuelve a leer cada medio segundo, así el cambio llega sin recargar.
 */
export function Orbe({ estado, escala = 1, className = "" }: { estado: EstadoAsistente; escala?: number; className?: string }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const estadoRef = useRef(estado);
  estadoRef.current = estado;
  const escalaRef = useRef(escala);
  escalaRef.current = escala;

  useEffect(() => {
    const canvas = lienzo.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const nube = crearNube();
    const calma = window.matchMedia("(prefers-reduced-motion: reduce)");
    const p: Parametros = { ...OBJETIVOS.reposo, brillo: 0, radio: 0.72 }; // aparece creciendo desde el centro
    let ancho = 0;
    let alto = 0;
    let dpr = 1;
    let t = 0;
    let giroY = 0;
    let nivel = 0;
    let base = 0; // radio en pantalla: persigue al tamaño del lienzo para que los cambios de diseño no salten
    let anterior = performance.now();
    let raf = 0;
    const rutas: number[][] = Array.from({ length: TONOS }, () => []);

    const medir = () => {
      const caja = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      ancho = Math.max(1, Math.round(caja.width * dpr));
      alto = Math.max(1, Math.round(caja.height * dpr));
      if (canvas.width !== ancho || canvas.height !== alto) {
        canvas.width = ancho;
        canvas.height = alto;
      }
    };
    const observador = new ResizeObserver(medir);
    observador.observe(canvas);
    medir();

    const leerColor = () => getComputedStyle(canvas).getPropertyValue("--color-orbe").trim() || "244, 244, 245";
    let color = leerColor();
    const vigilarColor = setInterval(() => (color = leerColor()), 500);

    const pintar = (ahora: number) => {
      raf = requestAnimationFrame(pintar);
      const dt = Math.min(0.05, (ahora - anterior) / 1000);
      anterior = ahora;
      const quieto = calma.matches ? 0.25 : 1;
      const objetivo = OBJETIVOS[estadoRef.current];

      // cada parámetro persigue a su objetivo: los cambios de estado nunca saltan
      (Object.keys(p) as (keyof Parametros)[]).forEach((k) => (p[k] = acercar(p[k], objetivo[k], k === "radio" || k === "brillo" ? 3.2 : 4.5, dt)));

      // volumen: sube rápido y baja despacio, para que el movimiento sea fluido y no tiemble
      const fuente = estadoRef.current === "hablando" ? pulso.voz : estadoRef.current === "escuchando" ? pulso.mic : 0;
      nivel = acercar(nivel, fuente, fuente > nivel ? 22 : 6, dt);

      t += dt * quieto;
      giroY += p.giro * dt * quieto;
      const inclinacion = 0.32 + Math.sin(t * 0.23) * 0.07;
      const cy = Math.cos(giroY);
      const sy = Math.sin(giroY);
      const cx = Math.cos(inclinacion);
      const sx = Math.sin(inclinacion);

      const centroX = ancho / 2;
      const centroY = alto / 2;
      const medida = Math.min(ancho, alto * 1.08) * 0.31 * escalaRef.current;
      base = base ? acercar(base, medida, 7, dt) : medida;
      const radioBase = base * p.radio;
      const camara = 3.4; // distancia de la cámara en radios: da la perspectiva
      const posBanda = Math.sin(t * 1.5);
      const f = t * p.flujo;

      ctx.clearRect(0, 0, ancho, alto);

      // resplandor detrás de la esfera, más vivo cuando hay voz
      const halo = ctx.createRadialGradient(centroX, centroY, radioBase * 0.15, centroX, centroY, radioBase * (1.75 + nivel * 0.35));
      halo.addColorStop(0, `rgba(${color}, ${(0.1 + nivel * 0.16) * p.brillo})`);
      halo.addColorStop(0.55, `rgba(${color}, ${0.035 * p.brillo})`);
      halo.addColorStop(1, `rgba(${color}, 0)`);
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, ancho, alto);

      for (const r of rutas) r.length = 0;
      for (let i = 0; i < nube.total; i++) {
        const x = nube.x[i];
        const y = nube.y[i];
        const z = nube.z[i];
        const nucleo = i >= PUNTOS && i < PUNTOS + NUCLEO;
        const polvo = i >= PUNTOS + NUCLEO;
        let radio = nube.capa[i];
        let luz = 0;

        if (nucleo) {
          // el núcleo late con la voz, a contratiempo de la superficie
          radio *= 1 + 0.06 * Math.sin(t * 0.9 + nube.fase[i]) + nivel * 0.35 * (p.empuje + p.eco * 0.5);
        } else if (!polvo) {
          // ondulación propia: tres ondas cruzadas que fluyen sobre la superficie
          const onda = Math.sin(x * 2.1 + f) * Math.sin(y * 2.7 - f * 0.8) * Math.sin(z * 2.3 + f * 0.6);
          const detalle = Math.sin((x + y + z) * 5 + nube.fase[i] + f * 2);
          radio += p.onda * (onda + 0.3 * detalle);
          // hablando: la voz empuja hacia afuera en ondas que bajan por la esfera
          if (p.empuje > 0.001) radio += p.empuje * nivel * (0.07 + 0.15 * (0.5 + 0.5 * Math.sin(y * 3.4 - t * 5.2 + onda * 1.6)));
          // escuchando: la esfera se recoge y vibra en anillos con la voz del cliente
          if (p.eco > 0.001) radio += p.eco * nivel * (0.1 * Math.sin(Math.acos(z) * 7 - t * 9) - 0.03);
          // pensando: una banda de luz recorre la esfera de polo a polo
          if (p.banda > 0.001) {
            const d = y - posBanda;
            const enBanda = Math.exp(-(d * d) / 0.03) * p.banda;
            radio += enBanda * 0.07;
            luz = enBanda * 0.55;
          }
        } else {
          radio += Math.sin(t * 0.4 + nube.fase[i]) * 0.04;
        }

        // giro sobre el eje vertical y una inclinación suave hacia quien mira
        const x1 = x * cy + z * sy;
        const z1 = z * cy - x * sy;
        const y2 = y * cx - z1 * sx;
        const z2 = z1 * cx + y * sx;
        const escala = (camara / (camara - z2 * radio)) * radioBase * radio;
        const px = centroX + x1 * escala;
        const py = centroY - y2 * escala;
        const cerca = (z2 + 1) / 2; // 0 al fondo, 1 al frente

        let alfa = p.brillo * (polvo ? 0.1 + 0.25 * cerca : nucleo ? 0.1 + 0.22 * cerca + nivel * 0.3 : 0.14 + 0.86 * cerca * cerca) + luz;
        if (polvo) alfa *= 0.75 + 0.25 * Math.sin(t * 0.8 + nube.fase[i]);
        if (alfa <= 0.02) continue;
        const tam = nube.tam[i] * (0.55 + 0.95 * cerca) * (1 + nivel * 0.35 * p.empuje) * dpr * Math.max(1, radioBase / 230);
        const tono = Math.min(TONOS - 1, Math.floor(Math.min(1, alfa) * TONOS));
        rutas[tono].push(px, py, tam);
      }

      for (let tono = 0; tono < TONOS; tono++) {
        const r = rutas[tono];
        if (!r.length) continue;
        ctx.fillStyle = `rgba(${color}, ${(tono + 0.6) / TONOS})`;
        ctx.beginPath();
        for (let k = 0; k < r.length; k += 3) {
          ctx.moveTo(r[k] + r[k + 2], r[k + 1]);
          ctx.arc(r[k], r[k + 1], r[k + 2], 0, Math.PI * 2);
        }
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(pintar);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(vigilarColor);
      observador.disconnect();
    };
  }, []);

  return <canvas ref={lienzo} aria-hidden className={`block h-full w-full ${className}`} />;
}
