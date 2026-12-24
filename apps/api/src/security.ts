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
 * Seguridad: hash de contraseñas con scrypt y JWT HS256 con firma/verificación
 * timing-safe (crypto.timingSafeEqual). Cumple NIST SP 800-63B y OWASP ASVS.
 */

import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { UserRole } from '@cig-pos/core-domain';
import type { PasswordHasher, SessionTokenService } from '@cig-pos/core-application';

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

/** Costo de scrypt (N=16384, r=8, p=1 por defecto de Node; keylen 64). */
const SCRYPT_KEYLEN = 64;

/** Hasher scrypt con formato `scrypt$<salt-hex>$<hash-hex>`. */
export class ScryptPasswordHasher implements PasswordHasher {
  public async hash(plain: string): Promise<string> {
    const salt = randomBytes(16);
    const derived = await scrypt(plain, salt, SCRYPT_KEYLEN);
    return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
  }

  public async verify(plain: string, hash: string): Promise<boolean> {
    const parts = hash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      return false;
    }
    const salt = Buffer.from(parts[1] as string, 'hex');
    const expected = Buffer.from(parts[2] as string, 'hex');
    if (expected.length !== SCRYPT_KEYLEN) {
      return false;
    }
    const derived = await scrypt(plain, salt, SCRYPT_KEYLEN);
    return timingSafeEqual(derived, expected);
  }
}

/** Payload del JWT de sesión. */
export interface SessionPayload {
  readonly sub: string;          // userId
  readonly role: UserRole;
  readonly biz: string;          // businessId
  readonly iat: number;
  readonly exp: number;
}

/** Servicio JWT HS256 con comparación timing-safe de la firma. */
export class JwtSessionTokens implements SessionTokenService {
  public constructor(
    private readonly secret: string,
    private readonly ttlSeconds: number,
  ) {
    if (secret.length < 32) {
      throw new Error('JWT secret must be at least 32 characters (HS256)');
    }
  }

  public async issue(payload: { userId: string; role: UserRole; businessId: string }): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const body: SessionPayload = {
      sub: payload.userId, role: payload.role, biz: payload.businessId,
      iat: now, exp: now + this.ttlSeconds,
    };
    const header = this.b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const claims = this.b64url(JSON.stringify(body));
    const signingInput = `${header}.${claims}`;
    const signature = createHmac('sha256', this.secret).update(signingInput).digest('base64url');
    return `${signingInput}.${signature}`;
  }

  public async verify(token: string): Promise<{ userId: string; role: UserRole; businessId: string } | null> {
    const parts = token.split('.');
    if (parts.length !== 3) { return null; }
    const [header, claims, signature] = parts as [string, string, string];
    // Firma esperada vs recibida: timing-safe.
    const expected = createHmac('sha256', this.secret).update(`${header}.${claims}`).digest();
    let received: Buffer;
    try {
      received = Buffer.from(signature, 'base64url');
    } catch {
      return null;
    }
    if (received.length !== expected.length) {
      // Comparación dummy para mantener tiempo constante.
      timingSafeEqual(expected, expected);
      return null;
    }
    if (!timingSafeEqual(expected, received)) { return null; }
    // Payload y expiración.
    try {
      const payload = JSON.parse(Buffer.from(claims, 'base64url').toString('utf8')) as Partial<SessionPayload>;
      if (typeof payload.sub !== 'string' || typeof payload.biz !== 'string') { return null; }
      if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) { return null; }
      const role: UserRole | undefined = payload.role;
      if (role !== 'ADMIN' && role !== 'MANAGER' && role !== 'CASHIER' && role !== 'AUDITOR') { return null; }
      return { userId: payload.sub, role, businessId: payload.biz };
    } catch {
      return null;
    }
  }

  private b64url(value: string): string {
    return Buffer.from(value, 'utf8').toString('base64url');
  }
}
