import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: {
    environment: "node",
    globalSetup: ["./tests/setup-db.ts"],
    // tests/ana.test.ts levanta la ANA simulada en este puerto
    env: { DATABASE_URL: "file:./test.db", ANA_SIMULADOR_URL: "http://127.0.0.1:5199", ANA_SINCRONIZAR_SEGUNDOS: "60" },
    fileParallelism: false,
  },
});
