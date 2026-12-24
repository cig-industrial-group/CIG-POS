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
import { randomUUID } from 'node:crypto';
import {
  Sale, SaleLine, SalePayment, CashSession, CreditAccount, CreditCharge, CreditPayment,
  Product, ProductVariant, PriceList, StockLevel, BusinessRuleError, InvalidInputError,
  Money, zeroMoney, BusinessId, StoreId, LocationId, RegisterId, UserId, ProductId, ProductVariantId,
  SaleId, CashSessionId, CreditAccountId, PaymentId, PriceListId, SaleLineId,
} from '../src/index.js';

const UUID = (): string => randomUUID();

describe('Sale (venta)', () => {
  const buildSale = (): Sale => new Sale(
    SaleId.of(UUID()), BusinessId.of(UUID()), StoreId.of(UUID()),
    RegisterId.of(UUID()), CashSessionId.of(UUID()), UserId.of(UUID()), 'MXN', new Date().toISOString(),
  );

  it('calcula neto, impuesto y total con precisión decimal', () => {
    const sale = buildSale();
    sale.addLine(new SaleLine(
      SaleLineId.of(UUID()), ProductVariantId.of(UUID()), 3,
      Money.fromString('19.9999', 'MXN'), zeroMoney('MXN'), 1600,
    ));
    // neto = 59.9997 ; impuesto 16% = 9.59995 → HALF_UP = 9.6000 ; total = 69.5997
    expect(sale.netTotal().toString()).toBe('59.9997');
    expect(sale.taxTotal().toString()).toBe('9.6000');
    expect(sale.total().toString()).toBe('69.5997');
  });

  it('aplica descuento por línea y valida que no exceda el bruto', () => {
    const sale = buildSale();
    sale.addLine(new SaleLine(
      SaleLineId.of(UUID()), ProductVariantId.of(UUID()), 1,
      Money.fromString('100', 'MXN'), Money.fromString('30', 'MXN'), 0,
    ));
    expect(sale.netTotal().toString()).toBe('70.0000');
    // descuento mayor que el bruto: netSubtotal lanza al calcularse
    sale.addLine(new SaleLine(
      SaleLineId.of(UUID()), ProductVariantId.of(UUID()), 1,
      Money.fromString('10', 'MXN'), Money.fromString('50', 'MXN'), 0,
    ));
    expect(() => sale.netTotal()).toThrow(BusinessRuleError);
  });

  it('rechaza cantidades no enteras o negativas', () => {
    expect(() => new SaleLine(
      SaleLineId.of(UUID()), ProductVariantId.of(UUID()), 0,
      Money.fromString('10', 'MXN'), zeroMoney('MXN'), 0,
    )).toThrow(InvalidInputError);
  });

  it('confirma si los pagos cubren el total y calcula cambio', () => {
    const sale = buildSale();
    sale.addLine(new SaleLine(
      SaleLineId.of(UUID()), ProductVariantId.of(UUID()), 2,
      Money.fromString('50', 'MXN'), zeroMoney('MXN'), 0,
    )); // total = 100
    sale.addPayment(new SalePayment(
      PaymentId.of(UUID()), 'CASH', Money.fromString('150', 'MXN'), null,
    ));
    sale.confirm();
    expect(sale.status).toBe('COMPLETED');
    expect(sale.changeDue().toString()).toBe('50.0000');
  });

  it('rechaza confirmación si los pagos no cubren el total', () => {
    const sale = buildSale();
    sale.addLine(new SaleLine(
      SaleLineId.of(UUID()), ProductVariantId.of(UUID()), 2,
      Money.fromString('50', 'MXN'), zeroMoney('MXN'), 0,
    ));
    sale.addPayment(new SalePayment(
      PaymentId.of(UUID()), 'CASH', Money.fromString('90', 'MXN'), null,
    ));
    expect(() => sale.confirm()).toThrow(/do not cover total/);
  });

  it('exige referencia de cuenta para pagos a crédito', () => {
    expect(() => new SalePayment(
      PaymentId.of(UUID()), 'CREDIT', Money.fromString('10', 'MXN'), null,
    )).toThrow(InvalidInputError);
  });

  it('no permite vender sin líneas', () => {
    const sale = buildSale();
    expect(() => sale.confirm()).toThrow(/without lines/);
  });

  it('marca reembolso una sola vez', () => {
    const sale = buildSale();
    sale.markRefunded();
    expect(() => sale.markRefunded()).toThrow(BusinessRuleError);
  });
});

describe('CashSession (cortes X/Z estilo Eleventa)', () => {
  const buildSession = (): CashSession => new CashSession(
    CashSessionId.of(UUID()), BusinessId.of(UUID()), StoreId.of(UUID()),
    RegisterId.of(UUID()), UserId.of(UUID()), 'MXN', '2026-12-24T10:00:00Z',
    Money.fromString('500', 'MXN'),
  );

  it('expectedCash = fondo + ventas − devoluciones + entradas − salidas', () => {
    const s = buildSession();
    s.recordCashSale(Money.fromString('200', 'MXN'), '2026-12-24T11:00:00Z');
    s.recordCashRefund(Money.fromString('50', 'MXN'), '2026-12-24T11:30:00Z');
    s.cashIn(Money.fromString('100', 'MXN'), 'cambio', '2026-12-24T12:00:00Z');
    s.cashOut(Money.fromString('30', 'MXN'), 'retiro', '2026-12-24T12:30:00Z');
    expect(s.expectedCash().toString()).toBe('720.0000');
  });

  it('corte X reporta sin cerrar', () => {
    const s = buildSession();
    s.recordCashSale(Money.fromString('100', 'MXN'), '2026-12-24T11:00:00Z');
    const x = s.xReport();
    expect(x.totalSales).toBe('100.0000');
    expect(x.expectedCash).toBe('600.0000');
    expect(s.status).toBe('OPEN');
  });

  it('corte Z cierra la sesión y calcula diferencia', () => {
    const s = buildSession();
    s.recordCashSale(Money.fromString('250', 'MXN'), '2026-12-24T11:00:00Z');
    const diff = s.close(Money.fromString('745', 'MXN'), '2026-12-24T20:00:00Z', 1);
    expect(diff.toString()).toBe('-5.0000'); // faltante
    expect(s.status).toBe('CLOSED');
    expect(s.zReportNumber).toBe(1);
    expect(s.countedCash).toBe('745.0000');
  });

  it('una vez cerrada no admite más movimientos', () => {
    const s = buildSession();
    s.close(Money.fromString('500', 'MXN'), '2026-12-24T20:00:00Z', 1);
    expect(() => s.recordCashSale(Money.fromString('1', 'MXN'), 'x')).toThrow(BusinessRuleError);
    expect(() => s.xReport()).toThrow(BusinessRuleError);
  });

  it('rechaza montos negativos en movimientos', () => {
    const s = buildSession();
    expect(() => s.recordCashSale(Money.fromString('-1', 'MXN'), 'x')).toThrow(BusinessRuleError);
  });
});

describe('CreditAccount (cuentas por cobrar)', () => {
  const buildAccount = (): CreditAccount => new CreditAccount(
    CreditAccountId.of(UUID()), BusinessId.of(UUID()), StoreId.of(UUID()),
    'Cliente Demo', 'cliente@demo.com', Money.fromString('1000', 'MXN'), 'MXN', new Date().toISOString(),
  );

  it('respeta el límite de crédito', () => {
    const a = buildAccount();
    a.addCharge(new CreditCharge('c1', 's1', Money.fromString('800', 'MXN'), new Date().toISOString()));
    expect(a.balance().toString()).toBe('800.0000');
    expect(() => a.addCharge(new CreditCharge('c2', 's2', Money.fromString('300', 'MXN'), new Date().toISOString())))
      .toThrow(/Credit limit exceeded/);
  });

  it('los pagos reducen el saldo y no pueden excederlo', () => {
    const a = buildAccount();
    a.addCharge(new CreditCharge('c1', 's1', Money.fromString('500', 'MXN'), new Date().toISOString()));
    a.addPayment(new CreditPayment('p1', Money.fromString('200', 'MXN'), new Date().toISOString(), 'u1', null));
    expect(a.balance().toString()).toBe('300.0000');
    expect(a.availableCredit().toString()).toBe('700.0000');
    expect(() => a.addPayment(new CreditPayment('p2', Money.fromString('301', 'MXN'), new Date().toISOString(), 'u1', null)))
      .toThrow(/exceeds outstanding balance/);
  });

  it('suspende y reactiva con transiciones válidas', () => {
    const a = buildAccount();
    a.suspend();
    expect(a.status).toBe('SUSPENDED');
    expect(() => a.addCharge(new CreditCharge('c1', 's1', Money.fromString('1', 'MXN'), new Date().toISOString())))
      .toThrow(BusinessRuleError);
    a.reactivate();
    expect(a.status).toBe('ACTIVE');
    expect(() => a.reactivate()).toThrow(BusinessRuleError);
  });
});

describe('Catálogo (productos, variantes, listas de precios, stock)', () => {
  it('valida SKU único por producto', () => {
    const p = new Product(ProductId.of(UUID()), BusinessId.of(UUID()), 'Camisa', 'Ropa', true, new Date().toISOString());
    p.addVariant(new ProductVariant(ProductVariantId.of(UUID()), 'CAM-ROJ-M', {}, 5));
    expect(() => p.addVariant(new ProductVariant(ProductVariantId.of(UUID()), 'CAM-ROJ-M', {}, 5))).toThrow(/Duplicate SKU/);
    expect(p.variantBySku('CAM-ROJ-M')).toBeDefined();
    expect(p.variantBySku('NOPE')).toBeUndefined();
  });

  it('rechaza SKUs con formato inválido', () => {
    expect(() => new ProductVariant(ProductVariantId.of(UUID()), 'a', {}, 0)).toThrow(InvalidInputError);
    expect(() => new ProductVariant(ProductVariantId.of(UUID()), 'sku con espacios!', {}, 0)).toThrow(InvalidInputError);
  });

  it('las listas de precios exigen la moneda de la lista', () => {
    const list = new PriceList(
      PriceListId.of(UUID()), BusinessId.of(UUID()),
      'Mayoreo', 'MXN', false, new Date().toISOString(),
    );
    const variantId = ProductVariantId.of(UUID());
    list.setPrice(variantId, Money.fromString('99.5', 'MXN'));
    expect(list.priceOf(variantId)?.toString()).toBe('99.5000');
    expect(() => list.setPrice(variantId, Money.fromString('99.5', 'USD'))).toThrow(BusinessRuleError);
    expect(list.size()).toBe(1);
  });

  it('StockLevel.applyDelta no permite stock negativo', () => {
    const s = new StockLevel(ProductVariantId.of(UUID()), 'loc-1', 10, 3);
    s.applyDelta(-7);
    expect(s.quantity).toBe(3);
    expect(s.isLow()).toBe(true);
    expect(() => s.applyDelta(-4)).toThrow(/Insufficient stock/); // 3 − 4 = −1
  });
});
