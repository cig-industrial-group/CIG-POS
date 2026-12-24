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
 * Runner de migraciones SQL idempotente sobre PostgreSQL.
 * Registra cada migración aplicada en schema_migrations; los archivos SQL
 * son idempotentes por sí mismos (IF NOT EXISTS), y el runner evita
 * doble aplicación con ON CONFLICT DO NOTHING.
 */

import { sql } from 'kysely';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Kysely } from 'kysely';
import type { CigDatabase } from './schema.js';

export interface AppliedMigration {
  readonly id: number;
  readonly name: string;
  readonly appliedAt: string;
}

/** Lista las migraciones ya aplicadas. */
export async function listAppliedMigrations(db: Kysely<CigDatabase>): Promise<AppliedMigration[]> {
  const rows = await db
    .selectFrom('schema_migrations')
    .select(['id', 'name', 'applied_at'])
    .orderBy('id', 'asc')
    .execute();
  return rows.map((r): AppliedMigration => ({ id: r.id, name: r.name, appliedAt: r.applied_at }));
}

/**
 * Aplica todas las migraciones pendientes del directorio dado.
 * Cada archivo: NNNN_nombre.sql (el número es el id).
 */
export async function runMigrations(
  db: Kysely<CigDatabase>,
  migrationsDir: string,
): Promise<{ applied: string[]; skipped: string[] }> {
  // Tabla de control (idempotente).
  await db.schema
    .createTable('schema_migrations')
    .ifNotExists()
    .addColumn('id', 'integer', (col) => col.primaryKey())
    .addColumn('name', 'varchar(200)', (col) => col.notNull())
    .addColumn('applied_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute();

  const already = new Set((await listAppliedMigrations(db)).map((m: AppliedMigration): number => m.id));
  const files = (await readdir(migrationsDir))
    .filter((f: string): boolean => /^\d{4}_.*\.sql$/.test(f))
    .sort();

  const applied: string[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    const id = Number.parseInt(file.slice(0, 4), 10);
    if (already.has(id)) {
      skipped.push(file);
      continue;
    }
    const content = await readFile(join(migrationsDir, file), 'utf8');
    await db.transaction().execute(async (trx) => {
      const compiled = sql.raw(content).compile(trx);
      await trx.executeQuery(compiled);
      await trx
        .insertInto('schema_migrations')
        .values({ id, name: file, applied_at: new Date().toISOString() })
        .onConflict((oc) => oc.column('id').doNothing())
        .execute();
    });
    applied.push(file);
  }
  return { applied, skipped };
}
