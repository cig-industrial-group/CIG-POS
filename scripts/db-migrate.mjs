#!/usr/bin/env node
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
 * Runner de migraciones SQL contra PostgreSQL (idempotente).
 * Uso:
 *   node scripts/db-migrate.mjs            # aplica migraciones pendientes
 *   node scripts/db-migrate.mjs --status   # lista el estado
 * Variables: CIG_DB_HOST, CIG_DB_PORT (15432), CIG_DB_NAME, CIG_DB_USER, CIG_DB_PASSWORD.
 */

import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'migrations');
const statusOnly = process.argv.includes('--status');

function requireEnv(name) {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    console.error(`[cig-pos] Falta la variable de entorno obligatoria: ${name}`);
    process.exit(1);
  }
  return value;
}

const db = new Kysely({
  dialect: new PostgresDialect({
    pool: new Pool({
      host: process.env['CIG_DB_HOST'] ?? '127.0.0.1',
      port: Number.parseInt(process.env['CIG_DB_PORT'] ?? '15432', 10),
      database: requireEnv('CIG_DB_NAME'),
      user: requireEnv('CIG_DB_USER'),
      password: requireEnv('CIG_DB_PASSWORD'),
      max: 4,
    }),
  }),
});

async function ensureControlTable() {
  await db.schema
    .createTable('schema_migrations')
    .ifNotExists()
    .addColumn('id', 'integer', (col) => col.primaryKey())
    .addColumn('name', 'varchar(200)', (col) => col.notNull())
    .addColumn('applied_at', 'timestamptz', (col) => col.notNull().defaultTo(db.fn.now()))
    .execute();
}

async function listApplied() {
  const rows = await db.selectFrom('schema_migrations').select(['id', 'name', 'applied_at']).orderBy('id', 'asc').execute();
  return rows;
}

try {
  await ensureControlTable();
  const applied = await listApplied();
  const appliedIds = new Set(applied.map((r) => r.id));

  if (statusOnly) {
    console.log('[cig-pos] Migraciones aplicadas:');
    for (const row of applied) {
      console.log(`  ✓ ${String(row.id).padStart(4, '0')}_${row.name} (${row.applied_at.toISOString()})`);
    }
    const files = (await readdir(migrationsDir)).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
    const pending = files.filter((f) => !appliedIds.has(Number.parseInt(f.slice(0, 4), 10)));
    if (pending.length > 0) {
      console.log('[cig-pos] Pendientes:');
      for (const f of pending) { console.log(`  … ${f}`); }
    } else {
      console.log('[cig-pos] Sin migraciones pendientes.');
    }
  } else {
    const files = (await readdir(migrationsDir)).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
    let count = 0;
    for (const file of files) {
      const id = Number.parseInt(file.slice(0, 4), 10);
      if (appliedIds.has(id)) { continue; }
      const sqlText = await readFile(join(migrationsDir, file), 'utf8');
      await db.transaction().execute(async (trx) => {
        await trx.executeQuery(db.sql.raw(sqlText).compile());
        await trx
          .insertInto('schema_migrations')
          .values({ id, name: file, applied_at: new Date().toISOString() })
          .onConflict((oc) => oc.column('id').doNothing())
          .execute();
      });
      console.log(`[cig-pos] Aplicada: ${file}`);
      count += 1;
    }
    if (count === 0) {
      console.log('[cig-pos] Sin migraciones pendientes (base de datos al día).');
    }
  }
} catch (error) {
  console.error('[cig-pos] Error de migración:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
