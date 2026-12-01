-- CreateTable
CREATE TABLE "kiosko_cuentas" (
    "clave" TEXT NOT NULL PRIMARY KEY,
    "perfil" TEXT NOT NULL DEFAULT '{}',
    "sincronizado_en" DATETIME,
    "creado_en" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "kiosko_productos" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "cuenta" TEXT NOT NULL,
    "id_ana" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "categoria" TEXT NOT NULL DEFAULT '',
    "descripcion" TEXT NOT NULL DEFAULT '',
    "unidad" TEXT NOT NULL DEFAULT 'unidad',
    "moneda" TEXT NOT NULL DEFAULT '',
    "precio_centavos" REAL NOT NULL,
    "stock_milesimas" REAL,
    "pendiente_milesimas" REAL NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "kiosko_pedidos" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "cuenta" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'confirmado',
    "canal" TEXT NOT NULL DEFAULT 'tactil',
    "totales" TEXT NOT NULL DEFAULT '[]',
    "creado_en" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "kiosko_items_pedido" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pedido_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "nombre_producto" TEXT NOT NULL,
    "unidad" TEXT NOT NULL DEFAULT 'unidad',
    "moneda" TEXT NOT NULL DEFAULT '',
    "cantidad_milesimas" REAL NOT NULL,
    "precio_centavos" REAL NOT NULL,
    "subtotal_centavos" REAL NOT NULL,
    CONSTRAINT "kiosko_items_pedido_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "kiosko_pedidos" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "kiosko_items_pedido_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "kiosko_productos" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "kiosko_consultas" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "cuenta" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "respuesta" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "canal" TEXT NOT NULL DEFAULT 'voz',
    "creado_en" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "kiosko_productos_cuenta_activo_idx" ON "kiosko_productos"("cuenta", "activo");

-- CreateIndex
CREATE UNIQUE INDEX "kiosko_productos_cuenta_id_ana_key" ON "kiosko_productos"("cuenta", "id_ana");

-- CreateIndex
CREATE INDEX "kiosko_pedidos_cuenta_creado_en_idx" ON "kiosko_pedidos"("cuenta", "creado_en");

-- CreateIndex
CREATE UNIQUE INDEX "kiosko_pedidos_cuenta_numero_key" ON "kiosko_pedidos"("cuenta", "numero");

-- CreateIndex
CREATE INDEX "kiosko_consultas_cuenta_creado_en_idx" ON "kiosko_consultas"("cuenta", "creado_en");
