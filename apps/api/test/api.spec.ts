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
 * Pruebas de integración de la API Fastify con adaptadores in-memory
 * (la lógica de rutas, auth, errores y redact sin PostgreSQL).
 */

import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/env.js';
import { ScryptPasswordHasher, JwtSessionTokens } from '../src/security.js';
import {
  InMemoryUserRepository, InMemoryOrganizationRepository, InMemoryCatalogRepository,
  InMemorySalesRepository, InMemoryCreditRepository, InMemorySetupTokenStore,
} from '@cig-pos/core-application';
import { sha256Hex } from '@cig-pos/core-application';
import type { FastifyInstance } from 'fastify';

const ENV = {
  ...process.env,
  NODE_ENV: 'test' as const,
  PORT: '8888',
  HOST: '0.0.0.0',
  CIG_DB_NAME: 'cigpos_test',
  CIG_DB_USER: 'cigpos',
  CIG_DB_PASSWORD: 'test-only',
  CIG_JWT_SECRET: 'x'.repeat(48),
  CIG_LOG_LEVEL: 'fatal' as const,
};

let app: FastifyInstance;
const SETUP_TOKEN = 'f'.repeat(64);

beforeAll(async () => {
  const env = loadEnv(ENV);
  const users = new InMemoryUserRepository();
  const setupStore = new InMemorySetupTokenStore(sha256Hex(SETUP_TOKEN));
  app = await buildApp({
    db: null as never,
    env,
    users,
    org: new InMemoryOrganizationRepository(),
    catalog: new InMemoryCatalogRepository(),
    sales: new InMemorySalesRepository(),
    credit: new InMemoryCreditRepository(),
    setupTokens: setupStore,
    hasher: new ScryptPasswordHasher(),
    sessionTokens: new JwtSessionTokens(env.CIG_JWT_SECRET, env.CIG_JWT_TTL_SECONDS),
  });
});

afterAll(async () => {
  await app.close();
});

describe('API HTTP (adaptadores in-memory)', () => {
  it('GET /health responde sin autenticación', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, status: 'healthy', version: '0.0.1' });
  });

  it('GET /setup/status reporta setup pendiente', async () => {
    const response = await app.inject({ method: 'GET', url: '/setup/status' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, setupCompleted: false });
  });

  it('las rutas privadas exigen Bearer token (401 sin cabecera)', async () => {
    const response = await app.inject({ method: 'GET', url: '/org/stores/00000000-0000-4000-8000-000000000000' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });
  });

  it('el token inválido también da 401 (verificación timing-safe)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/org/stores/00000000-0000-4000-8000-000000000000',
      headers: { authorization: 'Bearer token-invalido' },
    });
    expect(response.statusCode).toBe(401);
  });

  it('JWT válido pasa la autenticación', async () => {
    const tokens = new JwtSessionTokens('x'.repeat(48), 3600);
    const token = await tokens.issue({
      userId: '00000000-0000-4000-8000-000000000001',
      role: 'ADMIN',
      businessId: '00000000-0000-4000-8000-000000000002',
    });
    const response = await app.inject({
      method: 'GET',
      url: '/org/stores/00000000-0000-4000-8000-000000000002',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, data: [] });
  });

  it('scrypt hashea y verifica contraseñas correctamente', async () => {
    const hasher = new ScryptPasswordHasher();
    const hash = await hasher.hash('CigPos#2026-Seguro');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await hasher.verify('CigPos#2026-Seguro', hash)).toBe(true);
    expect(await hasher.verify('incorrecta', hash)).toBe(false);
  });

  it('JWT HS256: firma válida pasa, payload alterado se rechaza', async () => {
    const tokens = new JwtSessionTokens('secreto-de-48-caracteres-para-HS256!!', 3600);
    const token = await tokens.issue({ userId: 'u1', role: 'CASHIER', businessId: 'b1' });
    expect(await tokens.verify(token)).not.toBeNull();
    const parts = token.split('.');
    const forged = `${parts[0]}.${Buffer.from(JSON.stringify({ sub: 'otro', role: 'ADMIN', biz: 'b', exp: 9999999999 }), 'utf8').toString('base64url')}.${parts[2]}`;
    expect(await tokens.verify(forged)).toBeNull();
    const expired = new JwtSessionTokens('secreto-de-48-caracteres-para-HS256!!', -1 as unknown as number);
    const expiredToken = await expired.issue({ userId: 'u1', role: 'CASHIER', businessId: 'b1' });
    expect(await tokens.verify(expiredToken)).toBeNull();
  });
});
