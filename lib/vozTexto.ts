// Cómo se lee en voz alta lo que escribe el asistente (lo usan el navegador y ElevenLabs).
// Las abreviaturas de pantalla ("250 g", "$4.35", "12.000 COP") se convierten en palabras.

const MONEDAS: [RegExp, string][] = [
  [/COP|MXN|ARS|CLP|UYU|DOP/, "pesos"],
  [/VES|VED|BSS?|BSF/, "bolívares"],
  [/EUR|€/, "euros"],
  [/PEN|S\//, "soles"],
  [/BRL|R\$/, "reales"],
  [/GTQ/, "quetzales"],
  [/BOB/, "bolivianos"],
  [/CRC/, "colones"],
  [/PYG/, "guaraníes"],
  [/USD/, "dólares"],
];

export function textoParaVoz(t: string, idioma = "es") {
  const limpio = t.replace(/[*_#]/g, "").replace(/\s{2,}/g, " ").trim();
  if (idioma !== "es") return limpio;
  return limpio
    .replace(/\$(\d+)\.(\d{2})/g, (_, d, c) => (c === "00" ? `${d} dólares` : `${d} dólares con ${parseInt(c, 10)} centavos`))
    .replace(/(\d[\d.]*(?:,\d+)?) ([A-Za-z€$/]{1,5})(?=[\s.,;!?]|$)/g, (todo, cifra: string, m: string) => {
      const nombre = MONEDAS.find(([rx]) => new RegExp(`^(${rx.source})$`, "i").test(m))?.[1];
      return nombre ? `${cifra} ${nombre}` : todo;
    })
    .replace(/(\d)\s?kg\b/g, "$1 kilos")
    .replace(/(\d)\s?ml\b/g, "$1 mililitros")
    .replace(/(\d)\s?lb\b/g, "$1 libras")
    .replace(/(\d)\s?g\b/g, "$1 gramos")
    .replace(/(\d)\s?l\b/g, "$1 litros")
    .replace(/\b1 ud\./g, "1 unidad")
    .replace(/(\d) uds\./g, "$1 unidades")
    .replace(/\/ ud\./g, "la unidad")
    .replace(/\/ kg\b/g, "el kilo")
    .replace(/\/ l\b/g, "el litro")
    .replace(/\s{2,}/g, " ")
    .trim();
}
