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

import { describe, expect, it } from 'vitest';
import { Money, InvalidMoneyError, CurrencyMismatchError, zeroMoney } from '../src/value-objects/money.js';

describe('Money (regla no negociable: sin flotantes)', () => {
  it('representa montos como string canónico de 4 decimales', () => {
    const m = Money.fromString('123.4567', 'MXN');
    expect(m.toString()).toBe('123.4567');
    expect(m.toString()).not.toContain('e');
  });

  it('completa a 4 decimales exactos (espejo de NUMERIC(19,4))', () => {
    expect(Money.fromString('10', 'MXN').toString()).toBe('10.0000');
    expect(Money.fromString('0.1', 'MXN').toString()).toBe('0.1000');
  });

  it('rechaza notación científica y más de 4 decimales', () => {
    expect(() => Money.fromString('1e3', 'MXN')).toThrow(InvalidMoneyError);
    expect(() => Money.fromString('1.12345', 'MXN')).toThrow(InvalidMoneyError);
    expect(() => Money.fromString('', 'MXN')).toThrow(InvalidMoneyError);
    expect(() => Money.fromString('abc', 'MXN')).toThrow(InvalidMoneyError);
  });

  it('suma 0.1 + 0.2 = 0.3 EXACTO (los flotantes fallarían aquí)', () => {
    const result = Money.fromString('0.1', 'MXN').add(Money.fromString('0.2', 'MXN'));
    expect(result.toString()).toBe('0.3000');
  });

  it('acumula 0.1 mil veces sin error de redondeo IEEE 754', () => {
    let acc = zeroMoney('MXN');
    const tenth = Money.fromString('0.1', 'MXN');
    for (let i = 0; i < 1000; i += 1) {
      acc = acc.add(tenth);
    }
    expect(acc.toString()).toBe('100.0000');
  });

  it('rechaza operaciones entre monedas distintas', () => {
    const mxn = Money.fromString('10', 'MXN');
    const usd = Money.fromString('10', 'USD');
    expect(() => mxn.add(usd)).toThrow(CurrencyMismatchError);
    expect(() => mxn.subtract(usd)).toThrow(CurrencyMismatchError);
  });

  it('multiplica y divide con redondeo HALF_UP a 4 decimales', () => {
    const price = Money.fromString('19.9999', 'MXN');
    const triple = price.multiply(3);
    expect(triple.toString()).toBe('59.9997');
    const split = Money.fromString('100', 'MXN').divide(3);
    expect(split.toString()).toBe('33.3333');
  });

  it('convierte a unidades menores (bigint) sin pérdida', () => {
    const m = Money.fromString('123.4567', 'MXN');
    expect(m.toMinorUnits()).toBe(1234567n);
    expect(Money.fromMinorUnits(1234567n, 'MXN').toString()).toBe('123.4567');
    expect(Money.fromMinorUnits(-50n, 'MXN').toString()).toBe('-0.0050');
  });

  it('compara montos de forma exacta', () => {
    const a = Money.fromString('10.0000', 'MXN');
    const b = Money.fromString('10', 'MXN');
    const c = Money.fromString('10.0001', 'MXN');
    expect(a.equals(b)).toBe(true);
    expect(a.lessThan(c)).toBe(true);
    expect(c.greaterThan(a)).toBe(true);
    expect(a.lessThanOrEqual(b)).toBe(true);
  });

  it('distribuye proporcionalmente sin perder centavos (la suma es exacta)', () => {
    const total = Money.fromString('100', 'MXN');
    const parts = Money.allocateProportionally(total, [1, 1, 1]);
    const sum = parts.reduce((acc: string, p: Money): string => (acc === '' ? p.toString() : Money.fromString(acc, 'MXN').add(p).toString()), '');
    expect(parts).toHaveLength(3);
    expect(sum).toBe('100.0000');
  });

  it('distribución 3 partes de 100 da 33.3333 + 33.3333 + 33.3334', () => {
    const parts = Money.allocateProportionally(Money.fromString('100', 'MXN'), [1, 1, 1]);
    expect(parts[0]?.toString()).toBe('33.3333');
    expect(parts[1]?.toString()).toBe('33.3333');
    expect(parts[2]?.toString()).toBe('33.3334'); // la última absorbe el residuo
  });

  it('niega y verifica signos', () => {
    const m = Money.fromString('5', 'MXN');
    expect(m.negate().isNegative()).toBe(true);
    expect(m.isPositive()).toBe(true);
    expect(zeroMoney('MXN').isZero()).toBe(true);
  });
});
