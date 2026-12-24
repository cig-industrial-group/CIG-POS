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
 * Entidades de organización multitienda: Business → Store → Location → Register.
 * La jerarquía soporta multitienda, multicaja y multiubicación.
 */

import { BusinessRuleError, InvalidInputError } from '../errors.js';
import { BusinessId, LocationId, RegisterId, StoreId, UserId } from '../value-objects/ids.js';
import { Money } from '../value-objects/money.js';

/** Negocio (razón social) — raíz de la jerarquía. */
export class Business {
  public constructor(
    public readonly businessId: BusinessId,
    public readonly legalName: string,
    public readonly taxId: string | null,
    public readonly createdAt: string,
  ) {
    if (legalName.trim() === '') {
      throw new InvalidInputError('Business legal name cannot be empty');
    }
  }
}

/** Tienda. */
export class Store {
  public constructor(
    public readonly storeId: StoreId,
    public readonly businessId: BusinessId,
    public readonly name: string,
    public readonly address: string | null,
    public readonly phone: string | null,
    public readonly active: boolean,
    public readonly createdAt: string,
  ) {
    if (name.trim() === '') {
      throw new InvalidInputError('Store name cannot be empty');
    }
  }
}

/** Ubicación física dentro de una tienda (piso de venta, almacén, bodega). */
export class Location {
  public constructor(
    public readonly locationId: LocationId,
    public readonly storeId: StoreId,
    public readonly name: string,
    public readonly kind: 'SALES_FLOOR' | 'WAREHOUSE' | 'STORAGE_ROOM',
    public readonly active: boolean,
    public readonly createdAt: string,
  ) {
    if (name.trim() === '') {
      throw new InvalidInputError('Location name cannot be empty');
    }
  }
}

/** Caja registradora. Solo una sesión abierta a la vez (invariante). */
export class Register {
  public constructor(
    public readonly registerId: RegisterId,
    public readonly storeId: StoreId,
    public readonly locationId: LocationId,
    public readonly name: string,
    public readonly active: boolean,
    public readonly createdAt: string,
  ) {
    if (name.trim() === '') {
      throw new InvalidInputError('Register name cannot be empty');
    }
  }
}

/** Moneda habilitada por negocio (multimoneda). */
export class Currency {
  public constructor(
    public readonly businessId: BusinessId,
    public readonly code: string,
    public readonly name: string,
    public readonly symbol: string,
    public readonly exchangeRateToBase: string,
    public readonly isBase: boolean,
  ) {
    if (!/^[A-Z]{3}$/.test(code)) {
      throw new InvalidInputError(`Invalid ISO 4217 code "${code}"`);
    }
    if (isBase && exchangeRateToBase !== '1.0000') {
      throw new BusinessRuleError('Base currency must have exchange rate 1.0000');
    }
    if (!isBase && exchangeRateToBase === '1.0000') {
      throw new BusinessRuleError('Non-base currency must have an exchange rate != 1.0000');
    }
  }
}

/** Usuario del sistema con roles. */
export const USER_ROLES = ['ADMIN', 'MANAGER', 'CASHIER', 'AUDITOR'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export class User {
  public active: boolean = true;

  public constructor(
    public readonly userId: UserId,
    public readonly businessId: BusinessId,
    public readonly email: string,
    public readonly fullName: string,
    public readonly role: UserRole,
    public readonly passwordHash: string,
    public readonly createdAt: string,
  ) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new InvalidInputError(`Invalid email "${email}"`);
    }
    if (fullName.trim() === '') {
      throw new InvalidInputError('User full name cannot be empty');
    }
  }

  public isAdmin(): boolean {
    return this.role === 'ADMIN';
  }
}

/** Conversión multimoneda usando la tasa del negocio. */
export function convertMoney(amount: Money, rateFromToBase: string, rateTargetFromBase: string, targetCurrency: string): Money {
  const fromRate = Money.fromString(rateFromToBase, 'RATIO');
  const baseRate = Money.fromString(rateTargetFromBase, 'RATIO');
  const inBase = amount.divide(fromRate.toString());
  const converted = inBase.divide(baseRate.toString());
  return Money.fromString(converted.toString(), targetCurrency);
}

/** Fondo inicial de apertura de caja. */
export function validateOpeningFloat(openingFloat: Money): void {
  if (openingFloat.isNegative()) {
    throw new BusinessRuleError('Opening float cannot be negative');
  }
}
