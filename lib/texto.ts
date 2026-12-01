/** minúsculas, sin acentos, sin signos. "Maní" -> "mani". */
export function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9.,\s]/g, " ")
    .replace(/([a-z])\1{2,}/g, "$1") // palabras alargadas al hablar: "deee" -> "de", "pasaaas" -> "pasas"
    .replace(/\s+/g, " ")
    .trim();
}

// Muletillas y titubeos que llegan del micrófono: "dame 100 de... eh... pasas"
const MULETILLAS = /\b(e+h*|e+m+|m+|h+m+|a+h+|este|esteee|o sea|osea|pues|bueno|digamos|vale vale|ok ok)\b/g;
// Apodos, coloquialismos y groserías que no cambian el pedido:
// "pana, regálame 100 de esa vaina de merey", "coño, dame 100 de comino"
const COLOQUIAL = /\b(pana|mi pana|chamo|chama|chamito|mija|mijo|parce|parcero|wey|guey|broder|epale|oye|mira|porfa|porfis|esa vaina|vaina|conchale|mi amor|mi vida|mi reina|mi cielo|verga|marico|maricon|mierda|nojoda|no joda|joder|carajo|guevon|huevon|webon)\b/g;

/** Quita titubeos y repara "dee" -> "de". Se usa antes de leer un pedido o buscar un producto. */
export function quitarMuletillas(s: string): string {
  // "coño" se quita antes de normalizar: sin la ñ sería "cono", que sí puede ser un producto
  return normalizar(s.replace(/\bco[ñÑ][oa]s?(?![a-záéíóúñ])/gi, " ").replace(/\b1\/2\b/g, " medio ").replace(/\b1\/4\b/g, " un cuarto ").replace(/\b3\/4\b/g, " 750 gramos "))
    .replace(/\.{2,}/g, " ") // "de... eh... pasas"
    .replace(/\bdee\b/g, "de")
    // diminutivos: "un cuartico", "medio kilito", "cien gramitos"
    .replace(/\bcuarti(c|t)o\b/g, "cuarto")
    .replace(/\bkili(c|t)os?\b/g, "kilo")
    .replace(/\b(guilo|quilo|kilu|gilo)\b/g, "kilo") // el micrófono a veces oye "guilo"
    .replace(/\bgrami(c|t)os\b/g, "gramos")
    .replace(MULETILLAS, " ")
    .replace(COLOQUIAL, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Similitud 0..1 entre dos cadenas. */
export function similitud(a: string, b: string): number {
  const max = Math.max(a.length, b.length) || 1;
  return 1 - levenshtein(a, b) / max;
}

/**
 * Clave fonética para tolerar cómo se pronuncia y cómo lo transcribe el micrófono.
 * Pensada para el español de Venezuela y para personas que no pronuncian la "r"
 * (rotacismo y lambdacismo): "paprika", "papika" y "paplika" quedan muy cerca.
 *  - rr/r/l se unifican en "l"; v=b; z/ce/ci=s; ll=y; h muda; qu/c(a,o,u)=k; y final = i
 */
export function fonetica(s: string): string {
  return normalizar(s)
    .replace(/[.,]+/g, " ") // el micrófono transcribe con puntos y comas: "Ayacas." -> "ayacas"
    .replace(/\s+/g, " ")
    .trim()
    .replace(/h/g, "")
    .replace(/ll/g, "y")
    .replace(/rr/g, "r")
    .replace(/[rl]+/g, "l")
    .replace(/v/g, "b")
    .replace(/z/g, "s")
    .replace(/c([ei])/g, "s$1")
    .replace(/qu([ei])/g, "k$1")
    .replace(/c/g, "k")
    .replace(/y\b/g, "i")
    .replace(/(.)\1+/g, "$1");
}

/** Similitud que también compara la forma fonética y la palabra sin "r" ni "l". */
export function similitudFlexible(a: string, b: string): number {
  const directa = similitud(a, b);
  if (directa === 1) return 1;
  const fa = fonetica(a);
  const fb = fonetica(b);
  const fon = similitud(fa, fb);
  // quien no pronuncia la r a veces la omite: "papika" por "paprika"
  const sinL = similitud(fa.replace(/l/g, ""), fb.replace(/l/g, ""));
  return Math.max(directa, fon * 0.98, sinL * 0.95);
}
