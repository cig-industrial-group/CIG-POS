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
 * Variables de entorno validadas con Zod. La API no arranca sin una
 * configuración válida y completa (fail-fast, sin valores ocultos).
 */

import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8888),
  HOST: z.string().default('0.0.0.0'),

  CIG_DB_HOST: z.string().default('127.0.0.1'),
  CIG_DB_PORT: z.coerce.number().int().min(1).max(65535).default(15432),
  CIG_DB_NAME: z.string().min(1),
  CIG_DB_USER: z.string().min(1),
  CIG_DB_PASSWORD: z.string().min(1),
  CIG_DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  CIG_DB_SSL: z.enum(['true', 'false']).default('false'),

  /** Secreto JWT (HS256): mínimo 32 bytes en producción. */
  CIG_JWT_SECRET: z.string().min(32, 'JWT secret must be at least 32 characters'),
  CIG_JWT_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(28800),

  /** Log level pino. */
  CIG_LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  /** Rate limiting global. */
  CIG_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
  CIG_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
});

export type CigEnv = z.infer<typeof EnvSchema>;

/** Parsea y valida el entorno; lanza con mensaje claro si algo falta. */
export function loadEnv(env: NodeJS.ProcessEnv = process.env): CigEnv {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
