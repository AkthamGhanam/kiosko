export type CuentaSimulada = {
  uid: string;
  clave: string;
  empresa?: string;
  desactivada?: boolean;
  ficha: Record<string, unknown> | null;
  inventario: Record<string, unknown>[] | null;
};
export function cuentasDeEjemplo(): Record<string, CuentaSimulada>;
export function iniciarSimulador(opciones?: { puerto?: number; proyecto?: string; segundosToken?: number; silencio?: boolean }): Promise<{
  url: string;
  cuentas: Record<string, CuentaSimulada>;
  registro: string[];
  estado: { apagado: boolean };
  cerrar(): Promise<void>;
}>;
