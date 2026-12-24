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
 * Agregado Sale (venta) — referencia funcional de Eleventa POS:
 * líneas con variante/cantidad/precio, descuentos, impuestos, pagos y
 * cálculo de totales 100% con Money (decimal.js, sin flotantes).
 */

import { BusinessRuleError, InvalidInputError } from '../errors.js';
import type { SaleCompletedEvent } from '../events.js';
import { Money } from '../value-objects/money.js';
import { PaymentId, ProductVariantId, SaleId, SaleLineId, StoreId, RegisterId, BusinessId, CashSessionId, CreditAccountId, UserId } from '../value-objects/ids.js';

/** Medios de pago soportados (extensible). */
export const TENDER_TYPES = ['CASH', 'CARD', 'TRANSFER', 'CREDIT'] as const;
export type TenderType = (typeof TENDER_TYPES)[number];

/** Estado de la venta. */
export const SALE_STATUSES = ['COMPLETED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'VOIDED'] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

/** Una línea de venta. */
export class SaleLine {
  public constructor(
    public readonly lineId: SaleLineId,
    public readonly variantId: ProductVariantId,
    public readonly quantity: number,
    public readonly unitPrice: Money,
    public readonly discount: Money,
    public readonly taxRateBps: number,
  ) {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new InvalidInputError(`quantity must be a positive integer, got ${quantity}`);
    }
    if (taxRateBps < 0 || taxRateBps > 10000) {
      throw new InvalidInputError(`taxRateBps must be 0..10000, got ${taxRateBps}`);
    }
    if (discount.isNegative()) {
      throw new InvalidInputError('discount cannot be negative');
    }
  }

  /** Subtotal neto = cantidad × precio − descuento. */
  public netSubtotal(): Money {
    const gross = this.unitPrice.multiply(this.quantity);
    const net = gross.subtract(this.discount);
    if (net.isNegative()) {
      throw new BusinessRuleError('Line net subtotal cannot be negative (discount exceeds gross)');
    }
    return net;
  }

  /** Impuesto de la línea según tasa en puntos base (bps). */
  public taxAmount(): Money {
    return this.netSubtotal().multiply(this.taxRateBps / 10000);
  }

  /** Total de línea = neto + impuesto. */
  public lineTotal(): Money {
    return this.netSubtotal().add(this.taxAmount());
  }
}

/** Un pago aplicado a la venta. */
export class SalePayment {
  public constructor(
    public readonly paymentId: PaymentId,
    public readonly tenderType: TenderType,
    public readonly amount: Money,
    public readonly reference: string | null,
  ) {
    if (amount.isNegative()) {
      throw new InvalidInputError('Payment amount cannot be negative');
    }
    if (tenderType === 'CREDIT' && reference === null) {
      throw new InvalidInputError('CREDIT payments require a credit account reference');
    }
  }
}

/** Agregado raíz Venta. */
export class Sale {
  public readonly lines: SaleLine[] = [];
  public readonly payments: SalePayment[] = [];
  public status: SaleStatus = 'COMPLETED';

  public constructor(
    public readonly saleId: SaleId,
    public readonly businessId: BusinessId,
    public readonly storeId: StoreId,
    public readonly registerId: RegisterId,
    public readonly cashSessionId: CashSessionId,
    public readonly cashierId: UserId,
    public readonly currency: string,
    public readonly issuedAt: string,
    public readonly creditAccountId: CreditAccountId | null = null,
  ) {}

  public addLine(line: SaleLine): void {
    this.lines.push(line);
  }

  public addPayment(payment: SalePayment): void {
    this.payments.push(payment);
  }

  /** Suma de netos de líneas (antes de impuestos). */
  public netTotal(): Money {
    return this.lines.reduce((acc: Money, l: SaleLine): Money => acc.add(l.netSubtotal()), Money.fromString('0.0000', this.currency));
  }

  /** Suma de impuestos de líneas. */
  public taxTotal(): Money {
    return this.lines.reduce((acc: Money, l: SaleLine): Money => acc.add(l.taxAmount()), Money.fromString('0.0000', this.currency));
  }

  /** Total = neto + impuestos. */
  public total(): Money {
    return this.netTotal().add(this.taxTotal());
  }

  /** Total pagado (efectivo + tarjeta + transferencia + crédito). */
  public paidTotal(): Money {
    return this.payments.reduce((acc: Money, p: SalePayment): Money => acc.add(p.amount), Money.fromString('0.0000', this.currency));
  }

  /** Cambio a devolver = pagado en efectivo − total (si el efectivo cubre). */
  public changeDue(): Money {
    const cash = this.payments
      .filter((p: SalePayment): boolean => p.tenderType === 'CASH')
      .reduce((acc: Money, p: SalePayment): Money => acc.add(p.amount), Money.fromString('0.0000', this.currency));
    const total = this.total();
    if (cash.greaterThanOrEqual(total)) {
      return cash.subtract(total);
    }
    return Money.fromString('0.0000', this.currency);
  }

  /**
   * Valida y confirma la venta: totales cubiertos por pagos no-efectivo +
   * efectivo, crédito solo si hay cuenta asociada.
   */
  public confirm(): void {
    if (this.lines.length === 0) {
      throw new BusinessRuleError('Sale cannot be confirmed without lines', 'sales.created');
    }
    const total = this.total();
    const effective = this.paidTotal().subtract(this.payments.filter((p) => p.tenderType === 'CASH').reduce((a: Money, p: SalePayment): Money => a.add(p.amount), Money.fromString('0.0000', this.currency)));
    const cash = this.payments.filter((p) => p.tenderType === 'CASH').reduce((a: Money, p: SalePayment): Money => a.add(p.amount), Money.fromString('0.0000', this.currency));
    const cashApplied = cash.subtract(this.changeDue());
    const covered = effective.add(cashApplied);
    if (covered.lessThan(total)) {
      throw new BusinessRuleError(`Payments (${covered.toString()}) do not cover total (${total.toString()})`);
    }
    for (const p of this.payments) {
      if (p.tenderType === 'CREDIT' && this.creditAccountId === null) {
        throw new BusinessRuleError('CREDIT tender requires an associated credit account');
      }
    }
    this.status = 'COMPLETED';
  }

  /** Marca la venta como reembolsada total. */
  public markRefunded(): void {
    if (this.status === 'REFUNDED') {
      throw new BusinessRuleError('Sale is already refunded');
    }
    this.status = 'REFUNDED';
  }

  /** Evento de dominio emitido al completarse la venta. */
  public toCompletedEvent(): SaleCompletedEvent {
    return {
      eventName: 'sale.completed',
      occurredAt: this.issuedAt,
      aggregateId: this.saleId.value,
      saleId: this.saleId.value,
      storeId: this.storeId.value,
      registerId: this.registerId.value,
      businessId: this.businessId.value,
      total: this.total().toString(),
      currency: this.currency,
      lines: this.lines.map((l: SaleLine) => ({
        variantId: l.variantId.value,
        quantity: l.quantity,
        unitPrice: l.unitPrice.toString(),
        lineTotal: l.lineTotal().toString(),
      })),
    };
  }
}
