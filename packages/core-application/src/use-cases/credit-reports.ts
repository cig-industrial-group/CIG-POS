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
 * Casos de uso de CRÉDITO (cuentas por cobrar) y REPORTES gerenciales.
 */

import {
  CreditAccount, CreditAccountId, CreditPayment,
  BusinessId, StoreId, InvalidInputError, NotFoundError, Money,
  type CreditPaymentRegisteredEvent,
} from '@cig-pos/core-domain';
import {
  CreateCreditAccountSchema, RegisterCreditPaymentSchema, SalesSummaryQuerySchema,
  type CreateCreditAccountInput, type RegisterCreditPaymentInput, type SalesSummaryQueryInput,
} from '../dtos.js';
import type { Clock, CreditRepository, EventBus, IdGenerator, ReportsQueryPort } from '../ports.js';

function parseOrThrow<T>(schema: { safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: { path: (string | number)[]; message: string }[] } } }, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new InvalidInputError(`Validation failed: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return result.data;
}

/** Crear cuenta de crédito (cuentas por cobrar). */
export class CreateCreditAccountUseCase {
  public constructor(
    private readonly credit: CreditRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  public async execute(raw: CreateCreditAccountInput): Promise<{ creditAccountId: string; creditLimit: string }> {
    const input = parseOrThrow(CreateCreditAccountSchema, raw);
    const account = new CreditAccount(
      CreditAccountId.of(this.ids.uuid()),
      BusinessId.of(input.businessId),
      StoreId.of(input.storeId),
      input.customerName,
      input.customerEmail ?? null,
      Money.fromString(input.creditLimit, input.currency),
      input.currency,
      this.clock.isoNow(),
    );
    await this.credit.save(account);
    return { creditAccountId: account.creditAccountId.value, creditLimit: input.creditLimit };
  }
}

/** Registrar pago de una cuenta de crédito. */
export class RegisterCreditPaymentUseCase {
  public constructor(
    private readonly credit: CreditRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly events: EventBus,
  ) {}

  public async execute(raw: RegisterCreditPaymentInput): Promise<{ creditAccountId: string; newBalance: string }> {
    const input = parseOrThrow(RegisterCreditPaymentSchema, raw);
    const account = await this.credit.findById(input.creditAccountId);
    if (account === null) {
      throw new NotFoundError(`Credit account ${input.creditAccountId} not found`);
    }
    const payment = new CreditPayment(
      this.ids.uuid(),
      Money.fromString(input.amount, account.currency),
      this.clock.isoNow(),
      input.receivedBy,
      input.note ?? null,
    );
    account.addPayment(payment);
    await this.credit.save(account);

    const event: CreditPaymentRegisteredEvent = {
      eventName: 'credit.paymentRegistered',
      occurredAt: this.clock.isoNow(),
      aggregateId: account.creditAccountId.value,
      creditAccountId: account.creditAccountId.value,
      paymentId: payment.paymentId,
      amount: input.amount,
      currency: account.currency,
    };
    await this.events.publish(event);
    return { creditAccountId: account.creditAccountId.value, newBalance: account.balance().toString() };
  }
}

/** Consultar estado de cuenta. */
export class GetCreditAccountUseCase {
  public constructor(private readonly credit: CreditRepository) {}

  public async execute(creditAccountId: string): Promise<{
    creditAccountId: string;
    customerName: string;
    balance: string;
    availableCredit: string;
    status: string;
  }> {
    const account = await this.credit.findById(creditAccountId);
    if (account === null) {
      throw new NotFoundError(`Credit account ${creditAccountId} not found`);
    }
    return {
      creditAccountId: account.creditAccountId.value,
      customerName: account.customerName,
      balance: account.balance().toString(),
      availableCredit: account.availableCredit().toString(),
      status: account.status,
    };
  }
}

/** Reporte gerencial: resumen de ventas por tienda y rango. */
export class GetSalesSummaryUseCase {
  public constructor(private readonly reports: ReportsQueryPort) {}

  public async execute(raw: SalesSummaryQueryInput): Promise<import('../ports.js').SalesSummaryReport> {
    const input = parseOrThrow(SalesSummaryQuerySchema, raw);
    if (new Date(input.to).getTime() < new Date(input.from).getTime()) {
      throw new InvalidInputError('"to" must be after "from"');
    }
    return this.reports.salesSummary(input.storeId, input.from, input.to);
  }
}

/** Reporte gerencial: alertas de stock bajo. */
export class GetLowStockAlertsUseCase {
  public constructor(private readonly reports: ReportsQueryPort) {}

  public async execute(businessId: string): Promise<readonly { sku: string; locationId: string; quantity: number; reorderPoint: number }[]> {
    return this.reports.lowStockAlerts(businessId);
  }
}
