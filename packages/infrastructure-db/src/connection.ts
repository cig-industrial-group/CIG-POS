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
 * Conexión Kysely a PostgreSQL. El único motor permitido (SQLite prohibido).
 */

import { Kysely, PostgresDialect, type Generated } from 'kysely';
import { Pool } from 'pg';
import type { CigDatabase } from './schema.js';

export interface DbConfig {
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string;
  readonly maxConnections?: number;
  readonly ssl?: boolean;
}

/** Configuración desde variables de entorno con valores por defecto seguros. */
export function dbConfigFromEnv(env: NodeJS.ProcessEnv = process.env): DbConfig {
  const required = (name: string): string => {
    const value: string | undefined = env[name];
    if (value === undefined || value.trim() === '') {
      throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
  };
  return {
    host: env['CIG_DB_HOST'] ?? '127.0.0.1',
    port: Number.parseInt(env['CIG_DB_PORT'] ?? '15432', 10),
    database: required('CIG_DB_NAME'),
    user: required('CIG_DB_USER'),
    password: required('CIG_DB_PASSWORD'),
    maxConnections: Number.parseInt(env['CIG_DB_POOL_MAX'] ?? '10', 10),
    ssl: env['CIG_DB_SSL'] === 'true',
  };
}

/** Crea la instancia Kysely (pool pg). */
export function createKysely(config: DbConfig): Kysely<CigDatabase> {
  const pool = new Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    max: config.maxConnections ?? 10,
    ssl: config.ssl === true ? { rejectUnauthorized: false } : undefined,
  });
  return new Kysely<CigDatabase>({ dialect: new PostgresDialect({ pool }) });
}

export type { CigDatabase };
export type { Generated };
