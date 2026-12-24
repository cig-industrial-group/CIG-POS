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
 */

import { createKysely, dbConfigFromEnv, runMigrations, PgSetupTokenStore } from '@cig-pos/infrastructure-db';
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
  const migrationsDir = join(import.meta.dirname ?? '.', '..', '..', '..', 'migrations');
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
