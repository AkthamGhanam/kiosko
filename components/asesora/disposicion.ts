// Composición de la escena en un tótem 9:16. Todo se expresa como fracción del área visible
// (no en unidades fijas como "x = -1.2"): así la misma escena encaja en 1080×1920 y en 2160×3840,
// y en una ventana de desarrollo con otra proporción.
//
//   Conversación:  asesora en x = 0 (eje central), cuerpo entero, mirada a cámara.
//   Catálogo:      asesora en el tercio izquierdo (centro en -0,29·w), torso girado ~20° hacia las
//                  tarjetas; las tarjetas ocupan el centro-derecha en UNA columna numerada 1→4.
//
// Por qué una columna y no una cuadrícula 2×2: con voz, "el segundo" tiene que ser inequívoco.
// En 2×2 nadie sabe si el segundo es el de la derecha o el de abajo; en columna, sí.

export const CAMARA = { fov: 32, y: 1.05, distancia: 5.1, mira: 1.02 } as const;

/** Duración percibida de la transición centro ⇄ lateral (~0,7 s con este smoothTime). */
export const SUAVIDAD = 0.2;

export const GIRO_TORSO = 0.36; // rad (~20°) hacia el catálogo

export function posAsesora(ancho: number, catalogo: boolean): [number, number, number] {
  // -0,29 en vez de -1/3 exacto: con el torso girado, el hombro no se sale del borde del tótem
  return catalogo ? [-ancho * 0.29, 0, -0.05] : [0, 0, 0];
}

/** De fracción vertical del marco (0 = arriba, 1 = abajo) a altura en el mundo. */
export const yMundo = (alto: number, fraccion: number) => CAMARA.mira + (0.5 - fraccion) * alto;

/** Centro (mundo) de cada tarjeta: columna en el tercio centro-derecha, de arriba abajo, cada 15 % del alto. */
export function posTarjeta(ancho: number, alto: number, i: number): [number, number, number] {
  return [ancho * 0.19, yMundo(alto, 0.28 + i * 0.15), 0.15];
}

/** Línea de ayuda sobre las tarjetas («di "el 2"…»). */
export const posPista = (ancho: number, alto: number): [number, number, number] => [ancho * 0.19, yMundo(alto, 0.165), 0.15];
