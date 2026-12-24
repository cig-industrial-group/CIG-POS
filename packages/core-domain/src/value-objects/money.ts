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
 * Value Object Money.
 *
 * REGLA NO NEGOCIABLE #3: los flotantes están prohibidos para dinero.
 * - PostgreSQL almacena NUMERIC(19,4).
 * - TypeScript transporta los montos como `string`.
 * - Toda aritmética se delega a decimal.js (precisión arbitraria).
 */
import { Decimal } from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

/** Escala fija de 4 decimales, espejo de NUMERIC(19,4) de PostgreSQL. */
export const MONEY_SCALE = 4;

/** Longitud máxima de la parte entera (19 dígitos de NUMERIC(19,4)). */
export const MONEY_PRECISION = 19;

/** Código de moneda ISO 4217. */
export type CurrencyCode = string;

/** Expresión canónica: entero de hasta 19 dígitos + hasta 4 decimales. */
const CANONICAL_PATTERN = /^-?\d{1,19}(\.\d{1,4})?$/;

/** Error de dominio para montos inválidos. */
export class InvalidMoneyError extends Error {
  public constructor(value: string, reason: string) {
    super(`Invalid money value "${value}": ${reason}`);
    this.name = 'InvalidMoneyError';
  }
}

/** Error de dominio para operaciones entre monedas distintas. */
export class CurrencyMismatchError extends Error {
  public constructor(a: CurrencyCode, b: CurrencyCode) {
    super(`Currency mismatch: ${a} != ${b}`);
    this.name = 'CurrencyMismatchError';
  }
}

/**
 * Value Object inmutable de dinero.
 * La única representación externa es `string` canónico (ej. "123.4500").
 */
export class Money {
  private readonly amount: Decimal;
  public readonly currency: CurrencyCode;

  private constructor(amount: Decimal, currency: CurrencyCode) {
    this.amount = amount;
    this.currency = currency;
  }

  /** Crea Money desde un string canónico. Rechaza notación científica y >4 decimales. */
  public static fromString(value: string, currency: CurrencyCode): Money {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new InvalidMoneyError(value, 'must be a non-empty string');
    }
    if (!CANONICAL_PATTERN.test(value)) {
      throw new InvalidMoneyError(value, 'expected up to 19 integer digits and up to 4 decimal places, no scientific notation');
    }
    return new Money(new Decimal(value), currency);
  }

  /** Crea Money desde un entero de unidades menores (centavos ×100). Útil para pagos. */
  public static fromMinorUnits(minor: number | bigint, currency: CurrencyCode): Money {
    const asBig = BigInt(minor);
    const negative = asBig < 0n;
    const abs = negative ? -asBig : asBig;
    const units = abs / 10000n;
    const frac = abs % 10000n;
    const fracStr = frac.toString().padStart(4, '0');
    const str = `${negative ? '-' : ''}${units}.${fracStr}`;
    return Money.fromString(str, currency);
  }

  /** Representación canónica string con exactamente 4 decimales. */
  public toString(): string {
    return this.amount.toFixed(MONEY_SCALE);
  }

  /** Unidades menores (×10^4) como bigint, para persistencia entera si se requiere. */
  public toMinorUnits(): bigint {
    return BigInt(this.amount.times(10 ** MONEY_SCALE).toFixed(0));
  }

  public add(other: Money): Money {
    Money.assertSameCurrency(this, other);
    return new Money(this.amount.plus(other.amount), this.currency);
  }

  public subtract(other: Money): Money {
    Money.assertSameCurrency(this, other);
    return new Money(this.amount.minus(other.amount), this.currency);
  }

  public multiply(factor: number | string): Money {
    const f = new Decimal(factor);
    return new Money(this.amount.times(f).toDecimalPlaces(MONEY_SCALE), this.currency);
  }

  /** División con redondeo comercial HALF_UP a 4 decimales. */
  public divide(divisor: number | string): Money {
    const d = new Decimal(divisor);
    if (d.isZero()) {
      throw new InvalidMoneyError('0', 'division by zero');
    }
    return new Money(this.amount.dividedBy(d).toDecimalPlaces(MONEY_SCALE), this.currency);
  }

  public negate(): Money {
    return new Money(this.amount.negated(), this.currency);
  }

  public isZero(): boolean {
    return this.amount.isZero();
  }

  public isNegative(): boolean {
    return this.amount.isNegative();
  }

  public isPositive(): boolean {
    return this.amount.isPositive();
  }

  public greaterThan(other: Money): boolean {
    Money.assertSameCurrency(this, other);
    return this.amount.greaterThan(other.amount);
  }

  public greaterThanOrEqual(other: Money): boolean {
    Money.assertSameCurrency(this, other);
    return this.amount.greaterThanOrEqualTo(other.amount);
  }

  public lessThan(other: Money): boolean {
    Money.assertSameCurrency(this, other);
    return this.amount.lessThan(other.amount);
  }

  public lessThanOrEqual(other: Money): boolean {
    Money.assertSameCurrency(this, other);
    return this.amount.lessThanOrEqualTo(other.amount);
  }

  public equals(other: Money): boolean {
    return this.currency === other.currency && this.amount.equals(other.amount);
  }

  /**
   * Distribución proporcional sin pérdida de centavos (para descuentos e impuestos
   * por línea). La última parte absorbe el residuo para que la suma sea exacta.
   */
  public static allocateProportionally(total: Money, weights: readonly number[]): Money[] {
    if (weights.length === 0) {
      throw new InvalidMoneyError(total.toString(), 'allocation requires at least one weight');
    }
    const totalWeight = weights.reduce((acc: number, w: number): number => acc + w, 0);
    if (totalWeight <= 0) {
      throw new InvalidMoneyError(total.toString(), 'allocation weights must sum > 0');
    }
    const parts: Money[] = [];
    let distributed = new Decimal(0);
    for (let i = 0; i < weights.length; i += 1) {
      const w = weights[i] as number;
      const isLast = i === weights.length - 1;
      if (isLast) {
        const remainder = total.amount.minus(distributed);
        parts.push(new Money(remainder, total.currency));
      } else {
        const part = total.amount.times(w).dividedBy(totalWeight).toDecimalPlaces(MONEY_SCALE);
        parts.push(new Money(part, total.currency));
        distributed = distributed.plus(part);
      }
    }
    return parts;
  }

  private static assertSameCurrency(a: Money, b: Money): void {
    if (a.currency !== b.currency) {
      throw new CurrencyMismatchError(a.currency, b.currency);
    }
  }
}

/** Cero explícito en una moneda dada. */
export function zeroMoney(currency: CurrencyCode): Money {
  return Money.fromString('0.0000', currency);
}
