// npm run setup: crea .env si falta y aplica las migraciones de la base local.
// El kiosko no trae datos propios: cada cuenta ve los suyos (su ficha y su inventario de ANA) al iniciar sesión.
import { copyFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";

if (!existsSync(".env")) {
  copyFileSync(".env.example", ".env");
  console.log("Creado .env desde .env.example");
}
execSync("npx prisma migrate deploy", { stdio: "inherit" });
console.log("\nListo. Ejecuta: npm run dev  y abre http://localhost:3000");
console.log("Para probar sin cuentas reales: npm run demo (en otra terminal) y sigue lo que indica.");
