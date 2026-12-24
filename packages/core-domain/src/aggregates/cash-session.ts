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
 * Agregado CashSession (sesión de caja) — cortes X (parcial) y Z (cierre),
 * equivalente funcional a los cortes de caja de Eleventa POS.
 */

import { BusinessRuleError } from '../errors.js';
import { CashSessionId, RegisterId, StoreId, UserId, BusinessId } from '../value-objects/ids.js';
import { Money } from '../value-objects/money.js';

export const CASH_SESSION_STATUSES = ['OPEN', 'CLOSED'] as const;
export type CashSessionStatus = (typeof CASH_SESSION_STATUSES)[number];

/** Movimientos de efectivo dentro de la sesión. */
export const CASH_MOVEMENT_TYPES = ['SALE_CASH', 'REFUND_CASH', 'CASH_IN', 'CASH_OUT', 'OPENING_FLOAT'] as const;
export type CashMovementType = (typeof CASH_MOVEMENT_TYPES)[number];

export class CashMovement {
  public constructor(
    public readonly type: CashMovementType,
    public readonly amount: Money,
    public readonly at: string,
    public readonly reason: string | null,
  ) {
    if (type !== 'CASH_IN' && type !== 'CASH_OUT' && type !== 'OPENING_FLOAT' && type !== 'SALE_CASH' && type !== 'REFUND_CASH') {
      throw new BusinessRuleError(`Unknown cash movement type: ${type}`);
    }
    if (amount.isNegative()) {
      throw new BusinessRuleError('Cash movement amount cannot be negative');
    }
  }
}

/** Agregado raíz Sesión de Caja. */
export class CashSession {
  public readonly movements: CashMovement[] = [];
  public status: CashSessionStatus = 'OPEN';
  public closedAt: string | null = null;
  public countedCash: string | null = null;
  public zReportNumber: number | null = null;

  public constructor(
    public readonly cashSessionId: CashSessionId,
    public readonly businessId: BusinessId,
    public readonly storeId: StoreId,
    public readonly registerId: RegisterId,
    public readonly openedBy: UserId,
    public readonly currency: string,
    public readonly openedAt: string,
    public readonly openingFloat: Money,
  ) {
    this.movements.push(new CashMovement('OPENING_FLOAT', openingFloat, openedAt, null));
  }

  /** Registra entrada de efectivo (venta). */
  public recordCashSale(amount: Money, at: string): void {
    this.assertOpen();
    this.movements.push(new CashMovement('SALE_CASH', amount, at, null));
  }

  /** Registra devolución en efectivo. */
  public recordCashRefund(amount: Money, at: string): void {
    this.assertOpen();
    this.movements.push(new CashMovement('REFUND_CASH', amount, at, null));
  }

  /** Entrada manual de efectivo (p. ej. cambio adicional). */
  public cashIn(amount: Money, reason: string, at: string): void {
    this.assertOpen();
    this.movements.push(new CashMovement('CASH_IN', amount, at, reason));
  }

  /** Salida manual de efectivo (p. ej. retiro a bóveda). */
  public cashOut(amount: Money, reason: string, at: string): void {
    this.assertOpen();
    this.movements.push(new CashMovement('CASH_OUT', amount, at, reason));
  }

  /** Efectivo esperado en caja = fondo inicial + ventas − devoluciones + entradas − salidas. */
  public expectedCash(): Money {
    let total = Money.fromString('0.0000', this.currency);
    for (const m of this.movements) {
      switch (m.type) {
        case 'SALE_CASH':
        case 'CASH_IN':
        case 'OPENING_FLOAT':
          total = total.add(m.amount);
          break;
        case 'REFUND_CASH':
        case 'CASH_OUT':
          total = total.subtract(m.amount);
          break;
      }
    }
    return total;
  }

  /** Total de ventas de la sesión (para corte X/Z). */
  public totalSales(): Money {
    return this.movements
      .filter((m: CashMovement): boolean => m.type === 'SALE_CASH')
      .reduce((acc: Money, m: CashMovement): Money => acc.add(m.amount), Money.fromString('0.0000', this.currency));
  }

  /** Total de devoluciones de la sesión. */
  public totalRefunds(): Money {
    return this.movements
      .filter((m: CashMovement): boolean => m.type === 'REFUND_CASH')
      .reduce((acc: Money, m: CashMovement): Money => acc.add(m.amount), Money.fromString('0.0000', this.currency));
  }

  /**
   * Corte Z: cierra la sesión registrando el efectivo contado.
   * Devuelve la diferencia (contado − esperado); negativa = faltante.
   */
  public close(countedCash: Money, closedAt: string, zReportNumber: number): Money {
    this.assertOpen();
    const expected = this.expectedCash();
    if (countedCash.isNegative()) {
      throw new BusinessRuleError('Counted cash cannot be negative');
    }
    const difference = countedCash.subtract(expected);
    this.status = 'CLOSED';
    this.closedAt = closedAt;
    this.countedCash = countedCash.toString();
    this.zReportNumber = zReportNumber;
    return difference;
  }

  /** Corte X: reporte parcial sin cerrar la sesión. */
  public xReport(): {
    readonly sessionId: string;
    readonly openedAt: string;
    readonly expectedCash: string;
    readonly totalSales: string;
    readonly totalRefunds: string;
    readonly currency: string;
  } {
    this.assertOpen();
    return {
      sessionId: this.cashSessionId.value,
      openedAt: this.openedAt,
      expectedCash: this.expectedCash().toString(),
      totalSales: this.totalSales().toString(),
      totalRefunds: this.totalRefunds().toString(),
      currency: this.currency,
    };
  }

  private assertOpen(): void {
    if (this.status !== 'OPEN') {
      throw new BusinessRuleError('Cash session is already closed', 'cash.noOpenSession');
    }
  }
}
