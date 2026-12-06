-- CreateTable
CREATE TABLE "kiosko_imagenes" (
    "cuenta" TEXT NOT NULL,
    "uso" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "datos" BLOB NOT NULL,
    "version" TEXT NOT NULL,
    "creado_en" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("cuenta", "uso")
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_kiosko_cuentas" (
    "clave" TEXT NOT NULL PRIMARY KEY,
    "perfil" TEXT NOT NULL DEFAULT '{}',
    "personalizacion" TEXT NOT NULL DEFAULT '{}',
    "sincronizado_en" DATETIME,
    "creado_en" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_kiosko_cuentas" ("clave", "creado_en", "perfil", "sincronizado_en") SELECT "clave", "creado_en", "perfil", "sincronizado_en" FROM "kiosko_cuentas";
DROP TABLE "kiosko_cuentas";
ALTER TABLE "new_kiosko_cuentas" RENAME TO "kiosko_cuentas";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
