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
 * Agregado CreditAccount (cuenta por cobrar) con límite de crédito
 * y registro de pagos, referencia funcional de Eleventa POS.
 */

import { BusinessRuleError } from '../errors.js';
import { CreditAccountId, StoreId, BusinessId } from '../value-objects/ids.js';
import { Money } from '../value-objects/money.js';

/** Estado de la cuenta de crédito. */
export const CREDIT_ACCOUNT_STATUSES = ['ACTIVE', 'SUSPENDED', 'CLOSED'] as const;
export type CreditAccountStatus = (typeof CREDIT_ACCOUNT_STATUSES)[number];

/** Pago aplicado a la cuenta. */
export class CreditPayment {
  public constructor(
    public readonly paymentId: string,
    public readonly amount: Money,
    public readonly receivedAt: string,
    public readonly receivedBy: string,
    public readonly note: string | null,
  ) {
    if (amount.isNegative() || amount.isZero()) {
      throw new BusinessRuleError('Credit payment must be a positive amount');
    }
  }
}

/** Cargo (venta a crédito) aplicado a la cuenta. */
export class CreditCharge {
  public constructor(
    public readonly chargeId: string,
    public readonly saleId: string,
    public readonly amount: Money,
    public readonly chargedAt: string,
  ) {
    if (amount.isNegative() || amount.isZero()) {
      throw new BusinessRuleError('Credit charge must be a positive amount');
    }
  }
}

/** Agregado raíz Cuenta de Crédito. */
export class CreditAccount {
  public readonly charges: CreditCharge[] = [];
  public readonly payments: CreditPayment[] = [];
  public status: CreditAccountStatus = 'ACTIVE';

  public constructor(
    public readonly creditAccountId: CreditAccountId,
    public readonly businessId: BusinessId,
    public readonly storeId: StoreId,
    public readonly customerName: string,
    public readonly customerEmail: string | null,
    public readonly creditLimit: Money,
    public readonly currency: string,
    public readonly createdAt: string,
  ) {
    if (customerName.trim() === '') {
      throw new BusinessRuleError('Credit account requires a customer name');
    }
    if (creditLimit.isNegative()) {
      throw new BusinessRuleError('Credit limit cannot be negative');
    }
  }

  /** Saldo pendiente = cargos − pagos. */
  public balance(): Money {
    const charges = this.charges.reduce((acc: Money, c: CreditCharge): Money => acc.add(c.amount), Money.fromString('0.0000', this.currency));
    const payments = this.payments.reduce((acc: Money, p: CreditPayment): Money => acc.add(p.amount), Money.fromString('0.0000', this.currency));
    return charges.subtract(payments);
  }

  /** Crédito disponible = límite − saldo. */
  public availableCredit(): Money {
    return this.creditLimit.subtract(this.balance());
  }

  /** Registra un cargo por venta a crédito validando el límite. */
  public addCharge(charge: CreditCharge): void {
    this.assertActive();
    const projected = this.balance().add(charge.amount);
    if (projected.greaterThan(this.creditLimit)) {
      throw new BusinessRuleError(
        `Credit limit exceeded: projected ${projected.toString()} > limit ${this.creditLimit.toString()}`,
        'sales.creditLimitExceeded',
      );
    }
    this.charges.push(charge);
  }

  /** Registra un pago; no puede exceder el saldo pendiente. */
  public addPayment(payment: CreditPayment): void {
    this.assertActive();
    const balance = this.balance();
    if (payment.amount.greaterThan(balance)) {
      throw new BusinessRuleError(
        `Payment ${payment.amount.toString()} exceeds outstanding balance ${balance.toString()}`,
        'credit.paymentExceedsBalance',
      );
    }
    this.payments.push(payment);
  }

  /** Suspende la cuenta (no admite nuevos cargos). */
  public suspend(): void {
    if (this.status !== 'ACTIVE') {
      throw new BusinessRuleError('Only ACTIVE accounts can be suspended');
    }
    this.status = 'SUSPENDED';
  }

  /** Reactiva la cuenta. */
  public reactivate(): void {
    if (this.status !== 'SUSPENDED') {
      throw new BusinessRuleError('Only SUSPENDED accounts can be reactivated');
    }
    this.status = 'ACTIVE';
  }

  private assertActive(): void {
    if (this.status !== 'ACTIVE') {
      throw new BusinessRuleError(`Credit account is ${this.status}`);
    }
  }
}
