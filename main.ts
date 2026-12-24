/**
 * LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS
 *
 * Titular de todos los derechos: © 2026 Emmanuel Caballero De La Rosa
 * (Tijuana, Baja California, México).
 * Contacto: caballeroemmanuel966@gmail.com · emmanuel@emmanuel-mx.com
 *
 * Queda ESTRICTAMENTE PROHIBIDO copiar, modificar, distribuir, sublicenciar,
 * vender, explotar comercialmente, realizar ingeniería inversa, descompilar
 * o desensamblar este software, así como eliminar u ocultar este aviso,
 * sin autorización previa, expresa y por escrito del titular.
 * Ver LICENSE.md para el texto completo de la licencia.
 */

/**
 * Punto de entrada de la API CIG POS.
 * Escucha en 0.0.0.0:8888 (regla de la especificación).
 *
 * CORRECCIÓN V0.0.1-DEV (2026-12-24): la ruta de migraciones usaba cuatro
 * niveles de '..' y resolvía FUERA del proyecto (un nivel por encima de la
 * raíz) → runMigrations leía un directorio inexistente y el arranque moría
 * con ENOENT. Verificado empíricamente: import.meta.dirname del bundle
 * resuelve a apps/api/dist (su ubicación física), que está TRES niveles
 * bajo la raíz del proyecto; lo mismo ocurre con apps/api/src al ejecutar
 * el .ts. Por eso 'src(→..)api(→..)apps(→..)raíz' + /migrations son
 * exactamente tres '..'. Además, la ausencia del directorio se detecta con
 * un mensaje claro en lugar de un ENOENT críptico del runner.
 */

import { createKysely, dbConfigFromEnv, runMigrations, PgSetupTokenStore } from '@cig-pos/infrastructure-db';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv } from './env.js';
import { buildApp } from './app.js';
import {
  PgUserRepository, PgOrganizationRepository, PgCatalogRepository,
  PgSalesRepository, PgCreditRepository,
} from '@cig-pos/infrastructure-db';
import { ScryptPasswordHasher, JwtSessionTokens } from './security.js';

async function main(): Promise<void> {
  const env = loadEnv();
  const db = createKysely(dbConfigFromEnv(process.env));

  // Migraciones idempotentes al arranque.
  // apps/api/{src|dist} → ../../../ = raíz del proyecto (donde vive migrations/).
  const migrationsDir = join(import.meta.dirname ?? '.', '..', '..', '..', 'migrations');
  if (!existsSync(migrationsDir)) {
    throw new Error(`Directorio de migraciones no encontrado: ${migrationsDir}`);
  }
  const result = await runMigrations(db, migrationsDir);
  if (result.applied.length > 0) {
    console.log(`[cig-pos] migraciones aplicadas: ${result.applied.join(', ')}`);
  }

  const app = await buildApp({
    db,
    env,
    users: new PgUserRepository(db),
    org: new PgOrganizationRepository(db),
    catalog: new PgCatalogRepository(db),
    sales: new PgSalesRepository(db),
    credit: new PgCreditRepository(db),
    setupTokens: new PgSetupTokenStore(db),
    hasher: new ScryptPasswordHasher(),
    sessionTokens: new JwtSessionTokens(env.CIG_JWT_SECRET, env.CIG_JWT_TTL_SECONDS),
  });

  await app.listen({ host: env.HOST, port: env.PORT });
  app.log.info(`CIG POS API escuchando en ${env.HOST}:${env.PORT}`);
}

main().catch((error: unknown): never => {
  console.error('[cig-pos] fatal al iniciar:', error instanceof Error ? error.message : error);
  process.exit(1);
});
