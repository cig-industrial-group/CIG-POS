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

import { describe, expect, it, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  BusinessRuleError, NotFoundError, UnauthorizedError,
  Money, Business, BusinessId, User, UserId, StoreId, LocationId, RegisterId,
} from '@cig-pos/core-domain';
import {
  CompleteSetupUseCase, GetSetupStatusUseCase, LoginUseCase,
  CreateStoreUseCase, CreateLocationUseCase, CreateRegisterUseCase, CreateCurrencyUseCase,
  ListStoresUseCase, ListRegistersUseCase,
  CreateProductUseCase, CreatePriceListUseCase, SetPriceUseCase, AdjustStockUseCase, GetStockUseCase,
  CreateSaleUseCase, OpenCashSessionUseCase, GetXReportUseCase, CloseCashSessionUseCase, RefundSaleUseCase,
  CreateCreditAccountUseCase, RegisterCreditPaymentUseCase, GetCreditAccountUseCase,
  GetSalesSummaryUseCase, GetLowStockAlertsUseCase,
  InMemoryUserRepository, InMemoryOrganizationRepository, InMemoryCatalogRepository,
  InMemorySalesRepository, InMemoryCreditRepository, InMemorySetupTokenStore,
  InMemoryPasswordHasher, InMemorySessionTokens, InMemoryReportsQuery,
  InMemoryEventBus, SystemClock, CryptoIdGenerator,
  sha256Hex,
} from '../src/index.js';

/** Contexto de prueba con todos los adaptadores in-memory cableados. */
function buildContext() {
  const clock = new SystemClock();
  const ids = new CryptoIdGenerator();
  const bus = new InMemoryEventBus();
  const users = new InMemoryUserRepository();
  const org = new InMemoryOrganizationRepository();
  const catalog = new InMemoryCatalogRepository();
  const sales = new InMemorySalesRepository();
  const credit = new InMemoryCreditRepository();
  const hasher = new InMemoryPasswordHasher();
  const sessionTokens = new InMemorySessionTokens();
  const reports = new InMemoryReportsQuery(sales, catalog);
  return { clock, ids, bus, users, org, catalog, sales, credit, hasher, sessionTokens, reports };
}

const STRONG_PASSWORD = 'CigPos#2026-Seguro';

describe('Setup inicial (SETUP_TOKEN)', () => {
  let ctx: ReturnType<typeof buildContext>;

  beforeEach(() => {
    ctx = buildContext();
  });

  it('reporta setup pendiente cuando no hay usuarios', async () => {
    const useCase = new GetSetupStatusUseCase(ctx.users);
    const status = await useCase.execute();
    expect(status.setupCompleted).toBe(false);
  });

  it('crea el primer ADMIN con token válido y consume el token', async () => {
    const token = 'a'.repeat(64);
    const store = new InMemorySetupTokenStore(sha256Hex(token));
    const useCase = new CompleteSetupUseCase(ctx.users, ctx.org, ctx.hasher, store, ctx.clock, ctx.ids, ctx.bus);
    const result = await useCase.execute({
      setupToken: token,
      businessName: 'Comercial CIG SA de CV',
      adminEmail: 'admin@cig.mx',
      adminFullName: 'Emmanuel Caballero',
      adminPassword: STRONG_PASSWORD,
    });
    expect(result.adminEmail).toBe('admin@cig.mx');
    expect((await new GetSetupStatusUseCase(ctx.users).execute()).setupCompleted).toBe(true);
    // Token consumido: un segundo intento falla.
    await expect(useCase.execute({
      setupToken: token,
      businessName: 'Otro',
      adminEmail: 'x@y.mx',
      adminFullName: 'Otro',
      adminPassword: STRONG_PASSWORD,
    })).rejects.toThrow(/already completed|Setup token/i);
    expect(ctx.bus.publishedOfType('user.created')).toHaveLength(1);
  });

  it('rechaza token incorrecto sin crear nada', async () => {
    const store = new InMemorySetupTokenStore(sha256Hex('b'.repeat(64)));
    const useCase = new CompleteSetupUseCase(ctx.users, ctx.org, ctx.hasher, store, ctx.clock, ctx.ids, ctx.bus);
    await expect(useCase.execute({
      setupToken: 'a'.repeat(64),
      businessName: 'Comercial CIG',
      adminEmail: 'admin@cig.mx',
      adminFullName: 'Emmanuel',
      adminPassword: STRONG_PASSWORD,
    })).rejects.toThrow(UnauthorizedError);
    expect((await new GetSetupStatusUseCase(ctx.users).execute()).setupCompleted).toBe(false);
  });

  it('rechaza contraseñas débiles (NIST 800-63B)', async () => {
    const token = 'c'.repeat(64);
    const store = new InMemorySetupTokenStore(sha256Hex(token));
    const useCase = new CompleteSetupUseCase(ctx.users, ctx.org, ctx.hasher, store, ctx.clock, ctx.ids, ctx.bus);
    await expect(useCase.execute({
      setupToken: token,
      businessName: 'Comercial CIG',
      adminEmail: 'admin@cig.mx',
      adminFullName: 'Emmanuel',
      adminPassword: 'debil123',
    })).rejects.toThrow(/Validation failed/);
  });

  it('login con credenciales correctas e incorrectas', async () => {
    const token = 'd'.repeat(64);
    const store = new InMemorySetupTokenStore(sha256Hex(token));
    await new CompleteSetupUseCase(ctx.users, ctx.org, ctx.hasher, store, ctx.clock, ctx.ids, ctx.bus).execute({
      setupToken: token,
      businessName: 'Comercial CIG',
      adminEmail: 'admin@cig.mx',
      adminFullName: 'Emmanuel',
      adminPassword: STRONG_PASSWORD,
    });
    const login = new LoginUseCase(ctx.users, ctx.hasher, ctx.sessionTokens);
    const okResult = await login.execute({ email: 'admin@cig.mx', password: STRONG_PASSWORD });
    expect(okResult.user.role).toBe('ADMIN');
    await expect(login.execute({ email: 'admin@cig.mx', password: 'incorrecta' })).rejects.toThrow(UnauthorizedError);
    await expect(login.execute({ email: 'nadie@cig.mx', password: STRONG_PASSWORD })).rejects.toThrow(UnauthorizedError);
  });
});

describe('Organización (multitienda/multiubicación/multicaja/multimoneda)', () => {
  let ctx: ReturnType<typeof buildContext>;
  let businessId: string;

  beforeEach(async () => {
    ctx = buildContext();
    const business = new Business(BusinessId.of(randomUUID()), 'Comercial CIG SA de CV', 'CIC-900101', new Date().toISOString());
    await ctx.org.saveBusiness(business);
    businessId = business.businessId.value;
  });

  it('crea tienda → ubicación → caja encadenadas con validación', async () => {
    const createStore = new CreateStoreUseCase(ctx.org, ctx.clock, ctx.ids);
    const store = await createStore.execute({ businessId, name: 'CIG Zona Río', address: 'Tijuana, BC', phone: '664-123-4567' });
    expect(store.storeId).toBeDefined();

    const createLocation = new CreateLocationUseCase(ctx.org, ctx.clock, ctx.ids);
    const location = await createLocation.execute({ storeId: store.storeId, name: 'Piso de venta', kind: 'SALES_FLOOR' });
    expect(location.locationId).toBeDefined();

    const createRegister = new CreateRegisterUseCase(ctx.org, ctx.clock, ctx.ids);
    const register = await createRegister.execute({ storeId: store.storeId, locationId: location.locationId, name: 'Caja 1' });
    expect(register.registerId).toBeDefined();

    // Ubicación de otra tienda → rechazo.
    const store2 = await createStore.execute({ businessId, name: 'CIB Playas' });
    await expect(createRegister.execute({ storeId: store2.storeId, locationId: location.locationId, name: 'Caja X' }))
      .rejects.toThrow(BusinessRuleError);

    const list = await new ListStoresUseCase(ctx.org).execute(businessId);
    expect(list).toHaveLength(2);
    const registers = await new ListRegistersUseCase(ctx.org).execute(store.storeId);
    expect(registers).toHaveLength(1);
  });

  it('crea moneda base y rechaza segunda base / duplicada', async () => {
    const createCurrency = new CreateCurrencyUseCase(ctx.org, ctx.clock);
    await createCurrency.execute({ businessId, code: 'MXN', name: 'Peso mexicano', symbol: '$', exchangeRateToBase: '1.0000', isBase: true });
    await expect(createCurrency.execute({ businessId, code: 'USD', name: 'US Dollar', symbol: 'US$', exchangeRateToBase: '18.5000', isBase: true }))
      .rejects.toThrow(/base currency/);
    await expect(createCurrency.execute({ businessId, code: 'MXN', name: 'Peso', symbol: '$', exchangeRateToBase: '1.0000', isBase: false }))
      .rejects.toThrow(/already exists/);
  });
});

describe('Catálogo e inventario', () => {
  let ctx: ReturnType<typeof buildContext>;
  let businessId: string;
  let locationId: string;

  beforeEach(async () => {
    ctx = buildContext();
    const business = new Business(BusinessId.of(randomUUID()), 'Comercial CIG', null, new Date().toISOString());
    await ctx.org.saveBusiness(business);
    businessId = business.businessId.value;
    const store = await new CreateStoreUseCase(ctx.org, ctx.clock, ctx.ids).execute({ businessId, name: 'CIG Centro' });
    const location = await new CreateLocationUseCase(ctx.org, ctx.clock, ctx.ids).execute({ storeId: store.storeId, name: 'Piso', kind: 'SALES_FLOOR' });
    locationId = location.locationId;
  });

  it('crea producto con variantes y valida SKU único global', async () => {
    const useCase = new CreateProductUseCase(ctx.catalog, ctx.clock, ctx.ids);
    const p1 = await useCase.execute({
      businessId, name: 'Camisa Polo', category: 'Ropa', taxable: true,
      variants: [
        { sku: 'CAM-POLO-M-ROJ', attributes: { talla: 'M', color: 'Rojo' }, reorderPoint: 5 },
        { sku: 'CAM-POLO-G-AZU', attributes: { talla: 'G', color: 'Azul' }, reorderPoint: 5 },
      ],
    });
    expect(p1.skus).toHaveLength(2);
    await expect(useCase.execute({
      businessId, name: 'Otra camisa', category: 'Ropa', taxable: true,
      variants: [{ sku: 'CAM-POLO-M-ROJ', attributes: {}, reorderPoint: 1 }],
    })).rejects.toThrow(/already exists/);
  });

  it('ajusta stock y emite eventos (adjusted + lowStockDetected)', async () => {
    const product = await new CreateProductUseCase(ctx.catalog, ctx.clock, ctx.ids).execute({
      businessId, name: 'Refresco 600ml', taxable: true, category: 'Bebidas',
      variants: [{ sku: 'REF-600', attributes: {}, reorderPoint: 10 }],
    });
    const variantId = await ctx.catalog.findVariantBySku(businessId, 'REF-600');
    expect(variantId).not.toBeNull();
    const vid = (variantId as { variantId: string }).variantId;

    const adjust = new AdjustStockUseCase(ctx.catalog, ctx.clock, ctx.ids, ctx.bus);
    const result = await adjust.execute({ variantId: vid, locationId, delta: 100, reason: 'compra inicial' });
    expect(result.newQuantity).toBe(100);

    // Bajar de 100 a 8 cruzando el reorderPoint=10 dispara alerta.
    await adjust.execute({ variantId: vid, locationId, delta: -92, reason: 'venta mostrador' });
    const lowEvents = ctx.bus.publishedOfType('inventory.lowStockDetected');
    expect(lowEvents).toHaveLength(1);

    const stock = await new GetStockUseCase(ctx.catalog).execute(locationId);
    expect(stock[0]?.quantity).toBe(8);
    expect(stock[0]?.low).toBe(true);
  });

  it('rechaza ajustes que dejan stock negativo', async () => {
    const product = await new CreateProductUseCase(ctx.catalog, ctx.clock, ctx.ids).execute({
      businessId, name: 'Chicles', taxable: true, category: 'Dulces',
      variants: [{ sku: 'CHI-01', attributes: {}, reorderPoint: 0 }],
    });
    void product;
    const found = await ctx.catalog.findVariantBySku(businessId, 'CHI-01');
    const vid = (found as { variantId: string }).variantId;
    const adjust = new AdjustStockUseCase(ctx.catalog, ctx.clock, ctx.ids, ctx.bus);
    await expect(adjust.execute({ variantId: vid, locationId, delta: -1, reason: 'sin stock' }))
      .rejects.toThrow(/Insufficient stock/);
  });

  it('listas de precios múltiples con monedas distintas', async () => {
    const createList = new CreatePriceListUseCase(ctx.catalog, ctx.clock, ctx.ids);
    const mxn = await createList.execute({ businessId, name: 'Mostrador MXN', currency: 'MXN', isDefault: true });
    const usd = await createList.execute({ businessId, name: 'Export USD', currency: 'USD', isDefault: false });
    expect(mxn.priceListId).not.toBe(usd.priceListId);

    const product = await new CreateProductUseCase(ctx.catalog, ctx.clock, ctx.ids).execute({
      businessId, name: 'Playera', taxable: true, category: 'Ropa',
      variants: [{ sku: 'PLA-BAS', attributes: {}, reorderPoint: 3 }],
    });
    const found = await ctx.catalog.findVariantBySku(businessId, 'PLA-BAS');
    const vid = (found as { variantId: string }).variantId;

    const setPrice = new SetPriceUseCase(ctx.catalog);
    await setPrice.execute({ priceListId: mxn.priceListId, variantId: vid, price: '199.9900' });
    await setPrice.execute({ priceListId: usd.priceListId, variantId: vid, price: '11.5000' });
    // Precio en moneda distinta a la lista → rechazo.
    await expect(setPrice.execute({ priceListId: usd.priceListId, variantId: vid, price: '999.0000MXN' as unknown as string }))
      .rejects.toThrow();
  });
});

describe('Venta completa + caja + crédito + reportes (flujo integral)', () => {
  let ctx: ReturnType<typeof buildContext>;
  let businessId: string;
  let storeId: string;
  let registerId: string;
  let locationId: string;
  let variantId: string;
  let cashierId: string;

  beforeEach(async () => {
    ctx = buildContext();
    const business = new Business(BusinessId.of(randomUUID()), 'Comercial CIG', null, new Date().toISOString());
    await ctx.org.saveBusiness(business);
    businessId = business.businessId.value;
    const store = await new CreateStoreUseCase(ctx.org, ctx.clock, ctx.ids).execute({ businessId, name: 'CIG Plaza' });
    storeId = store.storeId;
    const location = await new CreateLocationUseCase(ctx.org, ctx.clock, ctx.ids).execute({ storeId, name: 'Piso', kind: 'SALES_FLOOR' });
    locationId = location.locationId;
    const register = await new CreateRegisterUseCase(ctx.org, ctx.clock, ctx.ids).execute({ storeId, locationId, name: 'Caja 1' });
    registerId = register.registerId;
    const product = await new CreateProductUseCase(ctx.catalog, ctx.clock, ctx.ids).execute({
      businessId, name: 'Café 500g', taxable: true, category: 'Abarrotes',
      variants: [{ sku: 'CAF-500', attributes: {}, reorderPoint: 5 }],
    });
    void product;
    const found = await ctx.catalog.findVariantBySku(businessId, 'CAF-500');
    variantId = (found as { variantId: string }).variantId;
    await new AdjustStockUseCase(ctx.catalog, ctx.clock, ctx.ids, ctx.bus).execute({ variantId, locationId, delta: 50, reason: 'inicial' });
    cashierId = randomUUID();
    await ctx.users.save(new User(UserId.of(cashierId), BusinessId.of(businessId), 'caja@cig.mx', 'Cajero', 'CASHIER', 'inm$0$', new Date().toISOString()));
  });

  it('flujo: abrir caja → vender → corte X → corte Z', async () => {
    const open = new OpenCashSessionUseCase(ctx.sales, ctx.org, ctx.clock, ctx.ids, ctx.bus);
    const session = await open.execute({ registerId, openedBy: cashierId, openingFloat: '500.0000' });
    expect(session.status).toBe('OPEN');

    // Segunda apertura de la misma caja → rechazo.
    await expect(open.execute({ registerId, openedBy: cashierId, openingFloat: '100.0000' }))
      .rejects.toThrow(/already has an open session/);

    const createSale = new CreateSaleUseCase(ctx.sales, ctx.catalog, ctx.credit, ctx.org, ctx.clock, ctx.ids, ctx.bus);
    const sale = await createSale.execute({
      storeId, registerId, cashierId, currency: 'MXN',
      lines: [{ variantId, quantity: 3, unitPrice: '100.0000', discount: '50.0000', taxRateBps: 1600 }],
      payments: [{ tenderType: 'CASH', amount: '350.0000', reference: null }],
    });
    // neto = 300 − 50 = 250 ; impuesto 16% = 40 ; total = 290 ; cambio = 60
    expect(sale.total).toBe('290.0000');
    expect(sale.changeDue).toBe('60.0000');
    expect(sale.status).toBe('COMPLETED');

    // Stock descontado: 50 − 3 = 47.
    const stock = await ctx.catalog.findStock(variantId, locationId);
    expect(stock?.quantity).toBe(47);

    // Corte X: efectivo esperado = 500 + 290 = 790.
    const x = await new GetXReportUseCase(ctx.sales).execute(registerId);
    expect(x.expectedCash).toBe('790.0000');
    expect(x.totalSales).toBe('290.0000');

    // Corte Z con faltante de 10: contado 780.
    const z = await new CloseCashSessionUseCase(ctx.sales, ctx.clock, ctx.bus).execute({
      cashSessionId: session.cashSessionId, countedCash: '780.0000', closedBy: cashierId,
    });
    expect(z.difference).toBe('-10.0000');
    expect(z.zReportNumber).toBe(1);
    expect(ctx.bus.publishedOfType('sale.completed')).toHaveLength(1);
    expect(ctx.bus.publishedOfType('cash.sessionClosed')).toHaveLength(1);
  });

  it('rechaza venta sin sesión de caja abierta', async () => {
    const createSale = new CreateSaleUseCase(ctx.sales, ctx.catalog, ctx.credit, ctx.org, ctx.clock, ctx.ids, ctx.bus);
    await expect(createSale.execute({
      storeId, registerId, cashierId, currency: 'MXN',
      lines: [{ variantId, quantity: 1, unitPrice: '10.0000', discount: '0.0000', taxRateBps: 0 }],
      payments: [{ tenderType: 'CASH', amount: '10.0000', reference: null }],
    })).rejects.toThrow(/no open cash session/);
  });

  it('rechaza venta con stock insuficiente', async () => {
    await new OpenCashSessionUseCase(ctx.sales, ctx.org, ctx.clock, ctx.ids, ctx.bus).execute({ registerId, openedBy: cashierId, openingFloat: '100.0000' });
    const createSale = new CreateSaleUseCase(ctx.sales, ctx.catalog, ctx.credit, ctx.org, ctx.clock, ctx.ids, ctx.bus);
    await expect(createSale.execute({
      storeId, registerId, cashierId, currency: 'MXN',
      lines: [{ variantId, quantity: 51, unitPrice: '10.0000', discount: '0.0000', taxRateBps: 0 }],
      payments: [{ tenderType: 'CASH', amount: '510.0000', reference: null }],
    })).rejects.toThrow(/Insufficient stock/);
  });

  it('venta a crédito respeta límite y permite pagos parciales', async () => {
    await new OpenCashSessionUseCase(ctx.sales, ctx.org, ctx.clock, ctx.ids, ctx.bus).execute({ registerId, openedBy: cashierId, openingFloat: '100.0000' });
    const createAccount = new CreateCreditAccountUseCase(ctx.credit, ctx.clock, ctx.ids);
    const account = await createAccount.execute({
      businessId, storeId, customerName: 'Tienda La Esquina', customerEmail: 'laesquina@correo.mx',
      creditLimit: '500.0000', currency: 'MXN',
    });

    const createSale = new CreateSaleUseCase(ctx.sales, ctx.catalog, ctx.credit, ctx.org, ctx.clock, ctx.ids, ctx.bus);
    // Venta a crédito de 3 × 100 sin impuesto = 300 ≤ 500.
    const sale = await createSale.execute({
      storeId, registerId, cashierId, currency: 'MXN', creditAccountId: account.creditAccountId,
      lines: [{ variantId, quantity: 3, unitPrice: '100.0000', discount: '0.0000', taxRateBps: 0 }],
      payments: [{ tenderType: 'CREDIT', amount: '300.0000', reference: account.creditAccountId }],
    });
    expect(sale.total).toBe('300.0000');

    // Estado de cuenta: saldo 300, disponible 200.
    const status = await new GetCreditAccountUseCase(ctx.credit).execute(account.creditAccountId);
    expect(status.balance).toBe('300.0000');
    expect(status.availableCredit).toBe('200.0000');

    // Excede el límite: otra venta de 300 más → total 600 > 500.
    await expect(createSale.execute({
      storeId, registerId, cashierId, currency: 'MXN', creditAccountId: account.creditAccountId,
      lines: [{ variantId, quantity: 3, unitPrice: '100.0000', discount: '0.0000', taxRateBps: 0 }],
      payments: [{ tenderType: 'CREDIT', amount: '300.0000', reference: account.creditAccountId }],
    })).rejects.toThrow(/Credit limit exceeded/);

    // Pago parcial de 200 y saldo final 100.
    const pay = new RegisterCreditPaymentUseCase(ctx.credit, ctx.clock, ctx.ids, ctx.bus);
    const afterPay = await pay.execute({ creditAccountId: account.creditAccountId, amount: '200.0000', receivedBy: cashierId, note: 'abono' });
    expect(afterPay.newBalance).toBe('100.0000');
    expect(ctx.bus.publishedOfType('credit.paymentRegistered')).toHaveLength(1);
  });

  it('reembolso repone stock y registra devolución de efectivo', async () => {
    await new OpenCashSessionUseCase(ctx.sales, ctx.org, ctx.clock, ctx.ids, ctx.bus).execute({ registerId, openedBy: cashierId, openingFloat: '200.0000' });
    const createSale = new CreateSaleUseCase(ctx.sales, ctx.catalog, ctx.credit, ctx.org, ctx.clock, ctx.ids, ctx.bus);
    const sale = await createSale.execute({
      storeId, registerId, cashierId, currency: 'MXN',
      lines: [{ variantId, quantity: 2, unitPrice: '50.0000', discount: '0.0000', taxRateBps: 0 }],
      payments: [{ tenderType: 'CASH', amount: '100.0000', reference: null }],
    });
    expect((await ctx.catalog.findStock(variantId, locationId))?.quantity).toBe(48);

    const refund = new RefundSaleUseCase(ctx.sales, ctx.catalog, ctx.credit, ctx.org, ctx.clock, ctx.bus);
    const result = await refund.execute({ saleId: sale.saleId, reason: 'producto defectuoso' });
    expect(result.refundedTotal).toBe('100.0000');
    expect((await ctx.catalog.findStock(variantId, locationId))?.quantity).toBe(50);

    // La sesión refleja la devolución: 200 + 100 − 100 = 200.
    const x = await new GetXReportUseCase(ctx.sales).execute(registerId);
    expect(x.expectedCash).toBe('200.0000');
    expect(ctx.bus.publishedOfType('sale.refunded')).toHaveLength(1);

    // Segundo reembolso de la misma venta → rechazo.
    await expect(refund.execute({ saleId: sale.saleId, reason: 'duplicado' })).rejects.toThrow(/already refunded/);
  });

  it('reportes: resumen de ventas y alertas de stock bajo', async () => {
    await new OpenCashSessionUseCase(ctx.sales, ctx.org, ctx.clock, ctx.ids, ctx.bus).execute({ registerId, openedBy: cashierId, openingFloat: '100.0000' });
    const createSale = new CreateSaleUseCase(ctx.sales, ctx.catalog, ctx.credit, ctx.org, ctx.clock, ctx.ids, ctx.bus);
    await createSale.execute({
      storeId, registerId, cashierId, currency: 'MXN',
      lines: [{ variantId, quantity: 2, unitPrice: '100.0000', discount: '0.0000', taxRateBps: 0 }],
      payments: [{ tenderType: 'CASH', amount: '200.0000', reference: null }],
    });
    const summary = await new GetSalesSummaryUseCase(ctx.reports).execute({
      storeId, from: '2026-01-01T00:00:00.000Z', to: '2026-12-31T23:59:59.999Z',
    });
    expect(summary.saleCount).toBe(1);
    expect(summary.netRevenue).toBe('200.0000');
    expect(summary.averageTicket).toBe('200.0000');

    const alerts = await new GetLowStockAlertsUseCase(ctx.reports).execute(businessId);
    expect(alerts).toHaveLength(0); // 48 > 5
  });
});
