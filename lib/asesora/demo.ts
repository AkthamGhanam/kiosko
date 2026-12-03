// Catálogo de ejemplo para el modo demo (/asesora?demo=1): sin cuenta, sin red, sin claves.
// Es solo para probar la experiencia; en producción el catálogo es el de la cuenta de ANA.
import type { ProductoVista } from "./tipos";

const p = (id: string, nombre: string, categoria: string, descripcion: string, precio: number, atributos: string[], muestra: string): ProductoVista => ({
  id, nombre, categoria, descripcion, precioCents: Math.round(precio * 100), moneda: "USD", atributos, muestra,
});

export const CATALOGO_DEMO: ProductoVista[] = [
  p("z1", "Zapatilla Ruta", "Zapatillas", "Para correr en asfalto. Amortiguación alta y suela ligera.", 89.9, ["negro", "running"], "#1f1f22"),
  p("z2", "Zapatilla Ruta", "Zapatillas", "Para correr en asfalto. Amortiguación alta y suela ligera.", 89.9, ["blanco", "running"], "#f1efea"),
  p("z3", "Zapatilla Sendero", "Zapatillas", "Para montaña y tierra. Agarre fuerte y puntera reforzada.", 109.0, ["verde", "trail"], "#3f6b4f"),
  p("z4", "Zapatilla Ciudad", "Zapatillas", "Para el día a día. Cómoda, ligera y fácil de combinar.", 64.5, ["gris", "urbano"], "#9a9aa0"),
  p("z5", "Zapatilla Ciudad", "Zapatillas", "Para el día a día. Cómoda, ligera y fácil de combinar.", 64.5, ["negro", "urbano"], "#26262a"),
  p("m1", "Mochila Diaria 20 L", "Mochilas", "Para el trabajo o la universidad. Bolsillo acolchado para portátil.", 49.0, ["negro"], "#2a2a2e"),
  p("m2", "Mochila Hidratación 8 L", "Mochilas", "Para correr o ir en bici. Incluye bolsa de agua de 2 litros.", 72.0, ["azul", "running"], "#2f5fb3"),
  p("r1", "Camiseta Técnica", "Ropa", "Tela que seca rápido y no guarda olor.", 24.9, ["blanco", "running"], "#f4f2ee"),
  p("r2", "Chaqueta Cortaviento", "Ropa", "Ligera, repele la lluvia y se guarda en su propio bolsillo.", 79.0, ["negro"], "#1f1f22"),
  p("r3", "Chaqueta Cortaviento", "Ropa", "Ligera, repele la lluvia y se guarda en su propio bolsillo.", 79.0, ["rojo"], "#c8363b"),
  p("a1", "Reloj GPS Pulso", "Accesorios", "Mide ritmo, distancia y pulso. Batería de 10 días.", 199.0, ["negro"], "#18181b"),
  p("a2", "Gorra Ligera", "Accesorios", "Visera curva y tela transpirable.", 19.9, ["blanco"], "#f4f2ee"),
];

export const PERFIL_DEMO_NOMBRE = "Lía";
