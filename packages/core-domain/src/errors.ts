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
 * Tipos de resultado estándar del dominio (patrón Result de Rust adaptado).
 * Evita excepciones de control de flujo en los casos de uso.
 */
export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

/**
 * Jerarquía de errores de dominio con código HTTP sugerido y clave i18n.
 * Ningún error de dominio expone stack traces: el adaptador HTTP los mapea.
 */
export abstract class DomainError extends Error {
  public readonly code: string;
  public readonly httpStatus: number;
  public readonly i18nKey: string;

  protected constructor(message: string, code: string, httpStatus: number, i18nKey: string) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.httpStatus = httpStatus;
    this.i18nKey = i18nKey;
  }

  /** Serialización segura para clientes (sin stack trace). */
  public toSafeJson(): { code: string; message: string; i18nKey: string } {
    return { code: this.code, message: this.message, i18nKey: this.i18nKey };
  }
}

export class ValidationError extends DomainError {
  public constructor(message: string) {
    super(message, 'VALIDATION_ERROR', 400, 'errors.validation');
  }
}

export class NotFoundError extends DomainError {
  public constructor(message: string) {
    super(message, 'NOT_FOUND', 404, 'errors.notFound');
  }
}

export class UnauthorizedError extends DomainError {
  public constructor(message: string) {
    super(message, 'UNAUTHORIZED', 401, 'errors.unauthorized');
  }
}

export class ForbiddenError extends DomainError {
  public constructor(message: string) {
    super(message, 'FORBIDDEN', 403, 'errors.forbidden');
  }
}

export class ConflictError extends DomainError {
  public constructor(message: string) {
    super(message, 'CONFLICT', 409, 'errors.conflict');
  }
}

export class RateLimitError extends DomainError {
  public constructor(message: string) {
    super(message, 'RATE_LIMITED', 429, 'errors.rateLimited');
  }
}

/** 400 — parámetros de entrada inválidos en un caso de uso. */
export class InvalidInputError extends ValidationError {
  public constructor(message: string) {
    super(message);
  }
}

/** 409 — invariante de negocio violada (stock, crédito, caja cerrada, etc.). */
export class BusinessRuleError extends ConflictError {
  public override readonly i18nKey: string;

  public constructor(message: string, i18nKey?: string) {
    super(message);
    this.i18nKey = i18nKey ?? 'errors.conflict';
  }
}
