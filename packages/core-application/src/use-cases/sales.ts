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
 * Casos de uso de VENTAS y CAJA: venta con descuento de stock en línea,
 * sesión de caja con corte X/Z, y devoluciones. Todo con Money (sin flotantes)
 * y publicación de eventos de dominio.
 */

import {
  Sale, SaleId, SaleLine, SaleLineId, SalePayment, PaymentId,
  CashSession, CashSessionId,
  StockLevel, ProductVariantId, StoreId, RegisterId, UserId, CreditAccountId, BusinessId,
  InvalidInputError, NotFoundError, BusinessRuleError, Money,
  type SaleCompletedEvent, type SaleRefundedEvent,
  type CashSessionOpenedEvent, type CashSessionClosedEvent,
} from '@cig-pos/core-domain';
import {
  CreateSaleSchema, OpenCashSessionSchema, CloseCashSessionSchema, CashMovementSchema, RefundSaleSchema,
  type CreateSaleInput, type OpenCashSessionInput, type CloseCashSessionInput, type CashMovementInput, type RefundSaleInput,
} from '../dtos.js';
import type { CatalogRepository, Clock, CreditRepository, EventBus, IdGenerator, OrganizationRepository, SalesRepository } from '../ports.js';

function parseOrThrow<T>(schema: { safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: { path: (string | number)[]; message: string }[] } } }, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new InvalidInputError(`Validation failed: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return result.data;
}

/**
 * Caso de uso: REGISTRAR VENTA.
 * Transacción lógica: valida sesión de caja abierta → descuenta stock por línea →
 * confirma pagos → persiste → publica sale.completed.
 */
export class CreateSaleUseCase {
  public constructor(
    private readonly sales: SalesRepository,
    private readonly catalog: CatalogRepository,
    private readonly credit: CreditRepository,
    private readonly org: OrganizationRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly events: EventBus,
  ) {}

  public async execute(raw: CreateSaleInput): Promise<{
    saleId: string;
    total: string;
    changeDue: string;
    status: string;
  }> {
    const input = parseOrThrow(CreateSaleSchema, raw);

    // 1. La caja debe tener sesión abierta.
    const session = await this.sales.findOpenSessionByRegister(input.registerId);
    if (session === null) {
      throw new BusinessRuleError('Register has no open cash session', 'sales.registerClosed');
    }

    // 2. Resolver la ubicación de la caja: el stock se descuenta de la
    //    ubicación (piso de venta) a la que pertenece la caja.
    const register = await this.org.findRegisterById(input.registerId);
    if (register === null) {
      throw new NotFoundError(`Register ${input.registerId} not found`);
    }
    const stockLocationId = register.locationId.value;

    // 3. Descuento de stock por línea (antes de persistir la venta).
    for (const line of input.lines) {
      const stock = await this.catalog.findStock(line.variantId, stockLocationId);
      const level = stock ?? new StockLevel(ProductVariantId.of(line.variantId), stockLocationId, 0, 0);
      if (level.quantity < line.quantity) {
        throw new BusinessRuleError(`Insufficient stock for variant ${line.variantId}: available ${level.quantity}, requested ${line.quantity}`, 'sales.insufficientStock');
      }
      level.applyDelta(-line.quantity);
      await this.catalog.saveStock(level);
    }

    // 3. Construir el agregado de venta.
    const sale = new Sale(
      SaleId.of(this.ids.uuid()),
      BusinessId.of(this.ids.uuid()),
      StoreId.of(input.storeId),
      RegisterId.of(input.registerId),
      session.cashSessionId,
      UserId.of(input.cashierId),
      input.currency,
      this.clock.isoNow(),
      input.creditAccountId !== undefined && input.creditAccountId !== null ? CreditAccountId.of(input.creditAccountId) : null,
    );

    for (const line of input.lines) {
      sale.addLine(new SaleLine(
        SaleLineId.of(this.ids.uuid()),
        ProductVariantId.of(line.variantId),
        line.quantity,
        Money.fromString(line.unitPrice, input.currency),
        Money.fromString(line.discount, input.currency),
        line.taxRateBps,
      ));
    }

    for (const p of input.payments) {
      sale.addPayment(new SalePayment(
        PaymentId.of(this.ids.uuid()),
        p.tenderType,
        Money.fromString(p.amount, input.currency),
        p.reference ?? null,
      ));
    }

    // 4. Cargos a crédito: validar cuenta y límite ANTES de confirmar.
    const creditPayments = sale.payments.filter((p: SalePayment): boolean => p.tenderType === 'CREDIT');
    if (creditPayments.length > 0) {
      if (sale.creditAccountId === null) {
        throw new BusinessRuleError('CREDIT payments require a credit account', 'sales.invalidTender');
      }
      const account = await this.credit.findById(sale.creditAccountId.value);
      if (account === null) {
        throw new NotFoundError(`Credit account ${sale.creditAccountId.value} not found`);
      }
      const creditTotal = creditPayments.reduce((acc: Money, p: SalePayment): Money => acc.add(p.amount), Money.fromString('0.0000', input.currency));
      const { CreditCharge } = await import('@cig-pos/core-domain');
      account.addCharge(new (CreditCharge)(this.ids.uuid(), sale.saleId.value, creditTotal, this.clock.isoNow()));
      await this.credit.save(account);
    }

    // 5. Confirmar (valida coberturas de pago y totales).
    sale.confirm();

    // 6. Registrar efectivo en la sesión de caja.
    const cashPayments = sale.payments.filter((p: SalePayment): boolean => p.tenderType === 'CASH');
    if (cashPayments.length > 0) {
      const cashGross = cashPayments.reduce((acc: Money, p: SalePayment): Money => acc.add(p.amount), Money.fromString('0.0000', input.currency));
      const netCash = cashGross.subtract(sale.changeDue());
      session.recordCashSale(netCash, this.clock.isoNow());
      await this.sales.saveCashSession(session);
    }

    // 7. Persistir y publicar evento.
    await this.sales.save(sale);
    const event: SaleCompletedEvent = sale.toCompletedEvent();
    await this.events.publish(event);

    return {
      saleId: sale.saleId.value,
      total: sale.total().toString(),
      changeDue: sale.changeDue().toString(),
      status: sale.status,
    };
  }
}

/** Abrir sesión de caja (fondo inicial). Solo una abierta por caja. */
export class OpenCashSessionUseCase {
  public constructor(
    private readonly sales: SalesRepository,
    private readonly org: OrganizationRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly events: EventBus,
  ) {}

  public async execute(raw: OpenCashSessionInput): Promise<{ cashSessionId: string; status: string }> {
    const input = parseOrThrow(OpenCashSessionSchema, raw);

    const open = await this.sales.findOpenSessionByRegister(input.registerId);
    if (open !== null) {
      throw new BusinessRuleError('Register already has an open session', 'cash.sessionAlreadyOpen');
    }
    // Resolver la caja real: tienda, negocio y moneda base del negocio.
    const register = await this.org.findRegisterById(input.registerId);
    if (register === null) {
      throw new NotFoundError(`Register ${input.registerId} not found`);
    }
    const store = await this.org.findStoreById(register.storeId.value);
    if (store === null) {
      throw new NotFoundError(`Store ${register.storeId.value} not found`);
    }
    const currencies = await this.org.listCurrencies(store.businessId.value);
    const base = currencies.find((c: import('@cig-pos/core-domain').Currency): boolean => c.isBase);
    const currency = base?.code ?? 'MXN';

    const session = new CashSession(
      CashSessionId.of(this.ids.uuid()),
      store.businessId,
      store.storeId,
      RegisterId.of(input.registerId),
      UserId.of(input.openedBy),
      currency,
      this.clock.isoNow(),
      Money.fromString(input.openingFloat, currency),
    );
    await this.sales.saveCashSession(session);
    const event: CashSessionOpenedEvent = {
      eventName: 'cash.sessionOpened',
      occurredAt: this.clock.isoNow(),
      aggregateId: session.cashSessionId.value,
      cashSessionId: session.cashSessionId.value,
      registerId: input.registerId,
      openingFloat: input.openingFloat,
      currency: session.currency,
    };
    await this.events.publish(event);
    return { cashSessionId: session.cashSessionId.value, status: session.status };
  }
}

/** Corte X: reporte parcial de la sesión abierta de una caja. */
export class GetXReportUseCase {
  public constructor(private readonly salesRepo: SalesRepository) {}

  public async execute(registerId: string): Promise<{
    cashSessionId: string;
    openedAt: string;
    expectedCash: string;
    totalSales: string;
    totalRefunds: string;
    currency: string;
  }> {
    const session = await this.salesRepo.findOpenSessionByRegister(registerId);
    if (session === null) {
      throw new BusinessRuleError('Register has no open cash session', 'cash.noOpenSession');
    }
    const x = session.xReport();
    return {
      cashSessionId: x.sessionId,
      openedAt: x.openedAt,
      expectedCash: x.expectedCash,
      totalSales: x.totalSales,
      totalRefunds: x.totalRefunds,
      currency: x.currency,
    };
  }
}

/** Corte Z: cierre de sesión con efectivo contado y diferencia. */
export class CloseCashSessionUseCase {
  public constructor(
    private readonly salesRepo: SalesRepository,
    private readonly clock: Clock,
    private readonly events: EventBus,
  ) {}

  public async execute(raw: CloseCashSessionInput): Promise<{
    cashSessionId: string;
    zReportNumber: number;
    expectedCash: string;
    countedCash: string;
    difference: string;
  }> {
    const input = parseOrThrow(CloseCashSessionSchema, raw);
    const session = await this.salesRepo.findCashSessionById(input.cashSessionId);
    if (session === null) {
      throw new NotFoundError(`Cash session ${input.cashSessionId} not found`);
    }
    if (session.status !== 'OPEN') {
      throw new BusinessRuleError('Cash session already closed', 'cash.noOpenSession');
    }
    const zNumber = await this.salesRepo.nextZReportNumber(session.registerId.value);
    const difference = session.close(
      Money.fromString(input.countedCash, session.currency),
      this.clock.isoNow(),
      zNumber,
    );
    await this.salesRepo.saveCashSession(session);
    const event: CashSessionClosedEvent = {
      eventName: 'cash.sessionClosed',
      occurredAt: this.clock.isoNow(),
      aggregateId: session.cashSessionId.value,
      cashSessionId: session.cashSessionId.value,
      registerId: session.registerId.value,
      zReportNumber: zNumber,
      countedCash: input.countedCash,
      expectedCash: session.expectedCash().toString(),
      difference: difference.toString(),
      currency: session.currency,
    };
    await this.events.publish(event);
    return {
      cashSessionId: session.cashSessionId.value,
      zReportNumber: zNumber,
      expectedCash: session.expectedCash().toString(),
      countedCash: input.countedCash,
      difference: difference.toString(),
    };
  }
}

/** Entrada/salida manual de efectivo en la sesión abierta. */
export class RecordCashMovementUseCase {
  public constructor(
    private readonly salesRepo: SalesRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(raw: CashMovementInput, direction: 'IN' | 'OUT'): Promise<{ expectedCash: string }> {
    const input = parseOrThrow(CashMovementSchema, raw);
    const session = await this.salesRepo.findCashSessionById(input.cashSessionId);
    if (session === null) {
      throw new NotFoundError(`Cash session ${input.cashSessionId} not found`);
    }
    const amount = Money.fromString(input.amount, session.currency);
    if (direction === 'IN') {
      session.cashIn(amount, input.reason, this.clock.isoNow());
    } else {
      session.cashOut(amount, input.reason, this.clock.isoNow());
    }
    await this.salesRepo.saveCashSession(session);
    return { expectedCash: session.expectedCash().toString() };
  }
}

/** Devolución total de una venta (reembolso) con reposición de stock. */
export class RefundSaleUseCase {
  public constructor(
    private readonly salesRepo: SalesRepository,
    private readonly catalog: CatalogRepository,
    _credit: CreditRepository,
    private readonly org: OrganizationRepository,
    private readonly clock: Clock,
    private readonly events: EventBus,
  ) {}

  public async execute(raw: RefundSaleInput): Promise<{ saleId: string; refundedTotal: string }> {
    const input = parseOrThrow(RefundSaleSchema, raw);
    const sale = await this.salesRepo.findById(input.saleId);
    if (sale === null) {
      throw new NotFoundError(`Sale ${input.saleId} not found`);
    }
    if (sale.status === 'REFUNDED') {
      throw new BusinessRuleError('Sale already refunded');
    }
    sale.markRefunded();

    // Reponer stock de cada línea en la ubicación de la caja (piso de venta).
    const refundRegister = await this.org.findRegisterById(sale.registerId.value);
    const restockLocationId = refundRegister?.locationId.value ?? sale.storeId.value;
    for (const line of sale.lines) {
      const stock = await this.catalog.findStock(line.variantId.value, restockLocationId);
      const level = stock ?? new StockLevel(line.variantId, restockLocationId, 0, 0);
      level.applyDelta(line.quantity);
      await this.catalog.saveStock(level);
    }

    // Reembolso en efectivo impacta la sesión abierta de la caja (si existe).
    const cashRefund = sale.payments
      .filter((p: SalePayment): boolean => p.tenderType === 'CASH')
      .reduce((acc: Money, p: SalePayment): Money => acc.add(p.amount), Money.fromString('0.0000', sale.currency));
    if (cashRefund.isPositive()) {
      const session = await this.salesRepo.findOpenSessionByRegister(sale.registerId.value);
      if (session !== null) {
        const netRefund = cashRefund.subtract(sale.changeDue());
        session.recordCashRefund(netRefund, this.clock.isoNow());
        await this.salesRepo.saveCashSession(session);
      }
    }

    await this.salesRepo.save(sale);
    const event: SaleRefundedEvent = {
      eventName: 'sale.refunded',
      occurredAt: this.clock.isoNow(),
      aggregateId: sale.saleId.value,
      saleId: sale.saleId.value,
      storeId: sale.storeId.value,
      totalRefunded: sale.total().toString(),
      currency: sale.currency,
    };
    await this.events.publish(event);
    return { saleId: sale.saleId.value, refundedTotal: sale.total().toString() };
  }
}
