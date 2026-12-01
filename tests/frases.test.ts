// Batería de frases reales: cómo habla la gente en un kiosko (muletillas, palabras alargadas,
// sin "r", diminutivos, números en palabras, errores del micrófono), contra los catálogos de dos
// cuentas distintas. Cada frase que el asistente no entienda (ver /admin → "Lo que el asistente no
// entendió") se puede agregar aquí y ajustar el intérprete hasta que pase.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { responder } from "@/lib/agente";
import { AsistenteBody } from "@/lib/esquemas";
import type { ProductoKiosko } from "@/lib/pedidos";
import { CAFE, ESPECIAS, perfilCafe, perfilEspecias, productosDeLaCuenta, sembrar } from "./datos";

let especias: ProductoKiosko[] = [];
let cafe: ProductoKiosko[] = [];

beforeAll(async () => {
  vi.stubEnv("GROQ_API_KEY", "");
  vi.stubEnv("GEMINI_API_KEY", "");
  await sembrar();
  especias = await productosDeLaCuenta(ESPECIAS);
  cafe = await productosDeLaCuenta(CAFE);
});

const enEspecias = (mensaje: string) => responder(AsistenteBody.parse({ mensaje, canal: "voz" }), { cuenta: ESPECIAS, perfil: perfilEspecias, productos: especias });
const enCafe = (mensaje: string) => responder(AsistenteBody.parse({ mensaje, canal: "voz" }), { cuenta: CAFE, perfil: perfilCafe, productos: cafe });
const carritoDe = (r: Awaited<ReturnType<typeof enEspecias>>, productos: ProductoKiosko[]) =>
  r.carrito.map((i) => `${productos.find((p) => p.id === i.productoId)?.nombre}:${i.cantidad}`).sort().join(" | ");

/** [frase, carrito esperado como "Producto:milésimas" separados por " | "] — tienda que vende al peso */
const AL_PESO: [string, string][] = [
  // muletillas y palabras alargadas
  ["dame 100 deee pasas", "Pasas:100"],
  ["dame 100 de... eh... pasas", "Pasas:100"],
  ["eeeh quiero 200 de merey", "Merey:200"],
  ["este... ponme 100 de comino", "Comino molido:100"],
  ["mmm dame cieeen gramos de canela", "Canela molida:100"],
  ["quiero 100 de pasaaas y 200 de almendraaas", "Pasas:100 | Almendras:200"],
  ["dame 300 dee avena", "Avena en hojuelas:300"],
  ["o sea, 100 de orégano, bueno, y 100 de ajo en polvo", "Orégano:100 | Ajo en polvo:100"],
  // sin r o cambiando r por l
  ["dame 100 de papika", "Paprika:100"],
  ["cien glamos de oégano", "Orégano:100"],
  ["quielo 200 de meley", "Merey:200"],
  ["tescientos gamos de almendlas", "Almendras:300"],
  ["dame 100 de pimienta nega", "Pimienta negra:100"],
  ["ponme 200 de ajonjolí", "Ajonjolí:200"],
  ["cien de mani salao", "Maní salado:100"],
  ["quiero 150 de clavo de olol", "Clavo de olor:150"],
  ["dame 100 de cumóo... comino", "Comino molido:100"],
  // formas de pedir
  ["regálame 200 de maní salado", "Maní salado:200"],
  ["échame 100 de canela por favor", "Canela molida:100"],
  ["me das 250 de avena", "Avena en hojuelas:250"],
  ["pásame 100 de nuez moscada", "Nuez moscada:100"],
  ["quisiera 200 gramos de linaza", "Linaza:200"],
  ["Sol, me vende 100 de onoto?", "Onoto:100"],
  ["véndeme medio kilo de merey", "Merey:500"],
  // cantidades
  ["un kilo de avena", "Avena en hojuelas:1000"],
  ["medio kilo de maní tostado", "Maní tostado:500"],
  ["un cuarto de almendras", "Almendras:250"],
  ["un cuartico de pasas", "Pasas:250"],
  ["medio kilito de maní dandy", "Maní Dandy:500"],
  ["kilo y medio de avena", "Avena en hojuelas:1500"],
  ["doscientos cincuenta de merey", "Merey:250"],
  ["ciento cincuenta gramos de nueces", "Nueces:150"],
  ["250gr de linaza", "Linaza:250"],
  ["1/2 kilo de avena", "Avena en hojuelas:500"],
  ["dos kilos de maní salado", "Maní salado:2000"],
  ["2 de avena", "Avena en hojuelas:2000"], // un número pequeño solo, en algo que se vende por kilo, son kilos
  ["cien gramitos de curry", "Curry:100"],
  // lo mínimo que se vende al peso
  ["dame 50 de paprika", "Paprika:100"],
  ["20 gramos de clavo", "Clavo de olor:100"],
  ["dame un poquito de canela", "Canela molida:100"],
  ["regálame una pizca de clavo", "Clavo de olor:100"],
  // varios productos, y mezcla de peso y unidades
  ["120 gr de avena, 100 de dandy y otros 100 de maní salado", "Avena en hojuelas:120 | Maní Dandy:100 | Maní salado:100"],
  ["un kilo de maní salado y medio de merey", "Maní salado:1000 | Merey:500"],
  ["Hola. Quiero 100 gramos de canela. Y 100 de clavo.", "Canela molida:100 | Clavo de olor:100"],
  ["dame 200 de pasas y dos bolsas reutilizables", "Pasas:200 | Bolsa reutilizable:2000"],
  ["una bolsa reutilizable", "Bolsa reutilizable:1000"],
  // coloquial
  ["chamo dame 100 de pasas", "Pasas:100"],
  ["pana ponme 200 de esa vaina de merey", "Merey:200"],
  ["coño dame 100 de comino", "Comino molido:100"],
  ["épale, regálame un cuarto de maní salado porfa", "Maní salado:250"],
  ["mija ponme medio de avena", "Avena en hojuelas:500"],
  // así llega del micrófono: con mayúscula y punto final
  ["Dame 100 de pasas.", "Pasas:100"],
];

describe("pedidos al peso dichos como habla la gente", () => {
  for (const [frase, esperado] of AL_PESO) {
    it(frase, async () => {
      const r = await enEspecias(frase);
      expect(carritoDe(r, especias), `respuesta: ${r.respuesta}`).toBe(esperado.split(" | ").sort().join(" | "));
    });
  }
});

/** Negocio que vende por unidades (y un producto por kilo) */
const POR_UNIDAD: [string, string][] = [
  ["dame dos capuchinos", "Capuchino:2000"],
  ["quiero un espresso", "Espresso:1000"],
  ["un capuchino y un croissant", "Capuchino:1000 | Croissant de mantequilla:1000"],
  ["tres limonadas de coco por favor", "Limonada de coco:3000"],
  ["eeeh dame un té chai y dos brownies", "Té chai:1000 | Brownie de chocolate:2000"],
  ["2 unidades de brownie", "Brownie de chocolate:2000"],
  ["media docena de croissants", "Croissant de mantequilla:6000"],
  ["un latte frío. Y un brownie de chocolate.", "Latte frío:1000 | Brownie de chocolate:1000"],
  ["250 gramos de café en grano", "Café en grano de la casa:250"],
  ["medio kilo de café en grano y un espresso", "Café en grano de la casa:500 | Espresso:1000"],
  // frases que no son pedidos aunque lleven "un/una"
  ["dame un momento", ""],
  ["eres una máquina", ""],
];

describe("pedidos por unidades", () => {
  for (const [frase, esperado] of POR_UNIDAD) {
    it(frase, async () => {
      const r = await enCafe(frase);
      expect(carritoDe(r, cafe), `respuesta: ${r.respuesta}`).toBe(esperado.split(" | ").sort().join(" | "));
    });
  }
});

/** [frase, texto que debe aparecer en la respuesta] */
const PREGUNTAS: [string, RegExp][] = [
  ["cuánto cuesta la canela", /Canela molida: cuesta \$18\.00 \/ kg/],
  ["a cómo está el kilo de merey", /Merey: cuesta \$24\.00 \/ kg/],
  ["para qué sirve la linaza", /Linaza: Para batidos, avena y panes/],
  ["qué tienen", /Aquí está el menú/],
  ["quiero maní salado", /¿Cuántos gramos de maní salado\?/],
];

describe("preguntas sobre el catálogo", () => {
  for (const [frase, rx] of PREGUNTAS) {
    it(frase, async () => {
      expect((await enEspecias(frase)).respuesta).toMatch(rx);
    });
  }
});

/** Charla, cumplidos, insultos y temas fuera de la tienda: una línea y de vuelta al pedido. */
const CHARLA: [string, RegExp][] = [
  ["cómo estás", /(Muy bien|Todo bien).*¿Qué desea llevar\?/],
  ["¿Qué tal?", /(Muy bien|Todo bien)/],
  ["quién eres", /Soy Sol, asistente de Especias del Valle/],
  ["eres un robot?", /Soy Sol/],
  ["gracias mi amor", /(A la orden|Con gusto)/],
  ["glacias", /(A la orden|Con gusto)/],
  ["chao", /Hasta pronto/],
  ["eres una estúpida", /Disculpe/],
  ["verga no me entiendes", /Disculpe/],
  ["cuéntame un chiste", /yo ayudo con los pedidos/],
  ["quién ganó el juego", /yo ayudo con los pedidos/],
  ["esta máquina no sirve", /Disculpe/],
];

describe("charla", () => {
  for (const [frase, rx] of CHARLA) {
    it(frase, async () => {
      const r = await enEspecias(frase);
      expect(r.respuesta).toMatch(rx);
      expect(r.carrito).toEqual([]);
    });
  }
});
