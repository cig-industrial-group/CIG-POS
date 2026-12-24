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
 * Repositorios PostgreSQL de catálogo (productos, listas de precios, stock)
 * y de ventas/sesiones de caja/crédito, más las consultas de reportes.
 */

import type { Kysely } from 'kysely';
import { Decimal } from 'decimal.js';
import {
  Product, ProductId, ProductVariant, ProductVariantId, PriceList, PriceListId, StockLevel,
  BusinessId, Sale, SaleId, SaleLine, SaleLineId, SalePayment, PaymentId, CashSession,
  CashSessionId, CashMovement, CreditAccount, CreditAccountId, CreditCharge, CreditPayment,
  StoreId, RegisterId, UserId, Money, NotFoundError,
} from '@cig-pos/core-domain';
import type {
  CatalogRepository, SalesRepository, CreditRepository, ReportsQueryPort, SalesSummaryReport,
} from '@cig-pos/core-application';
import type { CigDatabase } from './schema.js';

type Db = Kysely<CigDatabase>;

/** Repositorio de catálogo. */
export class PgCatalogRepository implements CatalogRepository {
  public constructor(private readonly db: Db) {}

  public async saveProduct(p: Product): Promise<void> {
    await this.db
      .insertInto('products')
      .values({ id: p.productId.value, business_id: p.businessId.value, name: p.name, category: p.category, taxable: p.taxable, created_at: p.createdAt })
      .onConflict((oc) => oc.column('id').doUpdateSet({ name: p.name, category: p.category, taxable: p.taxable }))
      .execute();
    for (const v of p.variants) {
      await this.db
        .insertInto('product_variants')
        .values({ id: v.variantId.value, product_id: p.productId.value, sku: v.sku, attributes: v.attributes, reorder_point: v.reorderPoint, created_at: p.createdAt })
        .onConflict((oc) => oc.column('id').doUpdateSet({ sku: v.sku, attributes: v.attributes, reorder_point: v.reorderPoint }))
        .execute();
    }
  }

  public async findProductById(id: string): Promise<Product | null> {
    const rows = await this.db
      .selectFrom('products')
      .innerJoin('product_variants', 'product_variants.product_id', 'products.id')
      .select(['products.id as pid', 'products.business_id', 'products.name as pname', 'products.category', 'products.taxable', 'products.created_at',
               'product_variants.id as vid', 'product_variants.sku', 'product_variants.attributes', 'product_variants.reorder_point'])
      .where('products.id', '=', id)
      .execute();
    if (rows.length === 0) { return null; }
    return PgCatalogRepository.hydrateProduct(rows);
  }

  public async listProducts(businessId: string, limit: number, offset: number): Promise<Product[]> {
    const products = await this.db.selectFrom('products').selectAll()
      .where('business_id', '=', businessId).orderBy('created_at', 'asc')
      .limit(limit).offset(offset).execute();
    const result: Product[] = [];
    for (const p of products) {
      const found = await this.findProductById(p.id);
      if (found !== null) { result.push(found); }
    }
    return result;
  }

  public async findVariantBySku(businessId: string, sku: string): Promise<{ product: Product; variantId: string } | null> {
    const row = await this.db
      .selectFrom('product_variants')
      .innerJoin('products', 'products.id', 'product_variants.product_id')
      .select(['product_variants.id as vid', 'products.id as pid'])
      .where('products.business_id', '=', businessId)
      .where('product_variants.sku', '=', sku)
      .executeTakeFirst();
    if (row === undefined) { return null; }
    const product = await this.findProductById(row.pid);
    if (product === null) { return null; }
    return { product, variantId: row.vid };
  }

  public async findProductByVariantId(variantId: string): Promise<Product | null> {
    const row = await this.db.selectFrom('product_variants').select(['product_id']).where('id', '=', variantId).executeTakeFirst();
    if (row === undefined) { return null; }
    return this.findProductById(row.product_id);
  }

  public async savePriceList(l: PriceList): Promise<void> {
    await this.db
      .insertInto('price_lists')
      .values({ id: l.priceListId.value, business_id: l.businessId.value, name: l.name, currency: l.currency, is_default: l.isDefault, created_at: l.createdAt })
      .onConflict((oc) => oc.column('id').doUpdateSet({ name: l.name, currency: l.currency, is_default: l.isDefault }))
      .execute();
    // Precios: leer del agregado vía priceOf por cada variante del negocio.
    const variants = await this.db.selectFrom('product_variants')
      .innerJoin('products', 'products.id', 'product_variants.product_id')
      .select(['product_variants.id'])
      .where('products.business_id', '=', l.businessId.value)
      .execute();
    for (const v of variants) {
      const price = l.priceOf(ProductVariantId.of(v.id));
      if (price !== undefined) {
        await this.db
          .insertInto('price_list_items')
          .values({ price_list_id: l.priceListId.value, variant_id: v.id, price: price.toString(), updated_at: new Date().toISOString() })
          .onConflict((oc) => oc.columns(['price_list_id', 'variant_id']).doUpdateSet({ price: price.toString(), updated_at: new Date().toISOString() }))
          .execute();
      }
    }
  }

  public async findPriceListById(id: string): Promise<PriceList | null> {
    const row = await this.db.selectFrom('price_lists').selectAll().where('id', '=', id).executeTakeFirst();
    if (row === undefined) { return null; }
    const list = new PriceList(PriceListId.of(row.id), BusinessId.of(row.business_id), row.name, row.currency, row.is_default, row.created_at);
    const items = await this.db.selectFrom('price_list_items').selectAll().where('price_list_id', '=', id).execute();
    for (const item of items) {
      list.setPrice(ProductVariantId.of(item.variant_id), Money.fromString(item.price, row.currency));
    }
    return list;
  }

  public async listPriceLists(businessId: string): Promise<PriceList[]> {
    const rows = await this.db.selectFrom('price_lists').selectAll().where('business_id', '=', businessId).execute();
    const result: PriceList[] = [];
    for (const r of rows) {
      const list = await this.findPriceListById(r.id);
      if (list !== null) { result.push(list); }
    }
    return result;
  }

  public async findStock(variantId: string, locationId: string): Promise<StockLevel | null> {
    const row = await this.db.selectFrom('stock_levels').selectAll()
      .where('variant_id', '=', variantId).where('location_id', '=', locationId)
      .executeTakeFirst();
    if (row === undefined) { return null; }
    return new StockLevel(ProductVariantId.of(row.variant_id), row.location_id, row.quantity, row.reorder_point);
  }

  public async listStockByLocation(locationId: string): Promise<StockLevel[]> {
    const rows = await this.db.selectFrom('stock_levels').selectAll().where('location_id', '=', locationId).execute();
    return rows.map((r) => new StockLevel(ProductVariantId.of(r.variant_id), r.location_id, r.quantity, r.reorder_point));
  }

  public async saveStock(level: StockLevel): Promise<void> {
    await this.db
      .insertInto('stock_levels')
      .values({
        variant_id: level.variantId.value, location_id: level.locationId,
        quantity: level.quantity, reorder_point: level.reorderPoint, updated_at: new Date().toISOString(),
      })
      .onConflict((oc) => oc.columns(['variant_id', 'location_id']).doUpdateSet({
        quantity: level.quantity, reorder_point: level.reorderPoint, updated_at: new Date().toISOString(),
      }))
      .execute();
  }

  private static hydrateProduct(rows: readonly {
    pid: string; business_id: string; pname: string; category: string | null; taxable: boolean;
    created_at: string; vid: string; sku: string; attributes: unknown; reorder_point: number;
  }[]): Product {
    const first = rows[0];
    if (first === undefined) { throw new NotFoundError('Product rows empty'); }
    const product = new Product(ProductId.of(first.pid), BusinessId.of(first.business_id), first.pname, first.category, first.taxable, first.created_at);
    for (const r of rows) {
      product.addVariant(new ProductVariant(
        ProductVariantId.of(r.vid), r.sku,
        (typeof r.attributes === 'object' && r.attributes !== null ? r.attributes : {}) as Record<string, string>,
        r.reorder_point,
      ));
    }
    return product;
  }
}

/** Repositorio de ventas y sesiones de caja. */
export class PgSalesRepository implements SalesRepository {
  public constructor(private readonly db: Db) {}

  public async save(sale: Sale): Promise<void> {
    await this.db
      .insertInto('sales')
      .values({
        id: sale.saleId.value, business_id: sale.businessId.value, store_id: sale.storeId.value,
        register_id: sale.registerId.value, cash_session_id: sale.cashSessionId.value,
        cashier_id: sale.cashierId.value, currency: sale.currency, status: sale.status,
        net_total: sale.netTotal().toString(), tax_total: sale.taxTotal().toString(),
        total: sale.total().toString(), credit_account_id: sale.creditAccountId?.value ?? null,
        issued_at: sale.issuedAt,
      })
      .onConflict((oc) => oc.column('id').doUpdateSet({ status: sale.status }))
      .execute();
    for (const line of sale.lines) {
      await this.db
        .insertInto('sale_lines')
        .values({
          id: line.lineId.value, sale_id: sale.saleId.value, variant_id: line.variantId.value,
          quantity: line.quantity, unit_price: line.unitPrice.toString(), discount: line.discount.toString(),
          tax_rate_bps: line.taxRateBps, line_total: line.lineTotal().toString(),
        })
        .execute();
    }
    for (const p of sale.payments) {
      await this.db
        .insertInto('sale_payments')
        .values({
          id: p.paymentId.value, sale_id: sale.saleId.value, tender_type: p.tenderType,
          amount: p.amount.toString(), reference: p.reference, created_at: sale.issuedAt,
        })
        .execute();
    }
  }

  public async findById(saleId: string): Promise<Sale | null> {
    const saleRow = await this.db.selectFrom('sales').selectAll().where('id', '=', saleId).executeTakeFirst();
    if (saleRow === undefined) { return null; }
    const sale = new Sale(
      SaleId.of(saleRow.id), BusinessId.of(saleRow.business_id), StoreId.of(saleRow.store_id),
      RegisterId.of(saleRow.register_id), CashSessionId.of(saleRow.cash_session_id),
      UserId.of(saleRow.cashier_id), saleRow.currency, saleRow.issued_at,
      saleRow.credit_account_id !== null ? CreditAccountId.of(saleRow.credit_account_id) : null,
    );
    sale.status = saleRow.status;
    const lines = await this.db.selectFrom('sale_lines').selectAll().where('sale_id', '=', saleId).execute();
    for (const l of lines) {
      sale.addLine(new SaleLine(
        SaleLineId.of(l.id), ProductVariantId.of(l.variant_id), l.quantity,
        Money.fromString(l.unit_price, saleRow.currency), Money.fromString(l.discount, saleRow.currency), l.tax_rate_bps,
      ));
    }
    const payments = await this.db.selectFrom('sale_payments').selectAll().where('sale_id', '=', saleId).execute();
    for (const p of payments) {
      sale.addPayment(new SalePayment(
        PaymentId.of(p.id), p.tender_type, Money.fromString(p.amount, saleRow.currency), p.reference,
      ));
    }
    return sale;
  }

  public async listByCashSession(cashSessionId: string): Promise<Sale[]> {
    const rows = await this.db.selectFrom('sales').selectAll().where('cash_session_id', '=', cashSessionId).execute();
    const result: Sale[] = [];
    for (const r of rows) {
      const sale = await this.findById(r.id);
      if (sale !== null) { result.push(sale); }
    }
    return result;
  }

  public async listByStoreAndDateRange(storeId: string, from: string, to: string, limit: number): Promise<Sale[]> {
    const rows = await this.db.selectFrom('sales').selectAll()
      .where('store_id', '=', storeId)
      .where('issued_at', '>=', from)
      .where('issued_at', '<=', to)
      .limit(limit)
      .execute();
    const result: Sale[] = [];
    for (const r of rows) {
      const sale = await this.findById(r.id);
      if (sale !== null) { result.push(sale); }
    }
    return result;
  }

  public async saveCashSession(session: CashSession): Promise<void> {
    await this.db
      .insertInto('cash_sessions')
      .values({
        id: session.cashSessionId.value, business_id: session.businessId.value, store_id: session.storeId.value,
        register_id: session.registerId.value, opened_by: session.openedBy.value, currency: session.currency,
        status: session.status, opening_float: session.openingFloat.toString(), opened_at: session.openedAt,
        closed_at: session.closedAt, counted_cash: session.countedCash, z_report_number: session.zReportNumber,
      })
      .onConflict((oc) => oc.column('id').doUpdateSet({
        status: session.status, closed_at: session.closedAt,
        counted_cash: session.countedCash, z_report_number: session.zReportNumber,
      }))
      .execute();
    // Movimientos: insertar los que falten (id determinista no disponible; se
    // guardan todos con ON CONFLICT por id generado — simplificado: se borra
    // y reinserta dentro de la misma transacción lógica del repositorio).
    await this.db.deleteFrom('cash_movements').where('cash_session_id', '=', session.cashSessionId.value).execute();
    for (const m of session.movements) {
      await this.db.insertInto('cash_movements').values({
        id: crypto.randomUUID(),
        cash_session_id: session.cashSessionId.value, type: m.type,
        amount: m.amount.toString(), reason: m.reason, occurred_at: m.at,
      }).execute();
    }
  }

  public async findCashSessionById(id: string): Promise<CashSession | null> {
    const row = await this.db.selectFrom('cash_sessions').selectAll().where('id', '=', id).executeTakeFirst();
    if (row === undefined) { return null; }
    const session = new CashSession(
      CashSessionId.of(row.id), BusinessId.of(row.business_id), StoreId.of(row.store_id),
      RegisterId.of(row.register_id), UserId.of(row.opened_by), row.currency, row.opened_at,
      Money.fromString(row.opening_float, row.currency),
    );
    const movements = await this.db.selectFrom('cash_movements').selectAll()
      .where('cash_session_id', '=', id).orderBy('occurred_at', 'asc').execute();
    session.movements.length = 0; // reconstruir desde la BD
    for (const m of movements) {
      session.movements.push(new CashMovement(m.type, Money.fromString(m.amount, row.currency), m.occurred_at, m.reason));
    }
    if (row.status === 'CLOSED' && row.counted_cash !== null && row.z_report_number !== null && row.closed_at !== null) {
      session.status = 'CLOSED';
      session.closedAt = row.closed_at;
      session.countedCash = row.counted_cash;
      session.zReportNumber = row.z_report_number;
    }
    return session;
  }

  public async findOpenSessionByRegister(registerId: string): Promise<CashSession | null> {
    const row = await this.db.selectFrom('cash_sessions').select(['id'])
      .where('register_id', '=', registerId).where('status', '=', 'OPEN')
      .executeTakeFirst();
    if (row === undefined) { return null; }
    return this.findCashSessionById(row.id);
  }

  public async nextZReportNumber(registerId: string): Promise<number> {
    const row = await this.db
      .selectFrom('cash_sessions')
      .select((eb) => eb.fn.max<number | null>('z_report_number').as('max_z'))
      .where('register_id', '=', registerId)
      .executeTakeFirst();
    return (row?.max_z ?? 0) + 1;
  }
}

/** Repositorio de cuentas de crédito. */
export class PgCreditRepository implements CreditRepository {
  public constructor(private readonly db: Db) {}

  public async save(account: CreditAccount): Promise<void> {
    await this.db
      .insertInto('credit_accounts')
      .values({
        id: account.creditAccountId.value, business_id: account.businessId.value, store_id: account.storeId.value,
        customer_name: account.customerName, customer_email: account.customerEmail,
        credit_limit: account.creditLimit.toString(), currency: account.currency,
        status: account.status, created_at: account.createdAt,
      })
      .onConflict((oc) => oc.column('id').doUpdateSet({
        customer_name: account.customerName, customer_email: account.customerEmail,
        credit_limit: account.creditLimit.toString(), status: account.status,
      }))
      .execute();
    // Recargar cargos y pagos: borrado + reinserción (sesgo pequeño, datos de cuenta).
    await this.db.deleteFrom('credit_charges').where('credit_account_id', '=', account.creditAccountId.value).execute();
    for (const c of account.charges) {
      await this.db.insertInto('credit_charges').values({
        id: c.chargeId, credit_account_id: account.creditAccountId.value, sale_id: c.saleId,
        amount: c.amount.toString(), charged_at: c.chargedAt,
      }).execute();
    }
    await this.db.deleteFrom('credit_payments').where('credit_account_id', '=', account.creditAccountId.value).execute();
    for (const p of account.payments) {
      await this.db.insertInto('credit_payments').values({
        id: p.paymentId, credit_account_id: account.creditAccountId.value,
        amount: p.amount.toString(), received_by: p.receivedBy, note: p.note, received_at: p.receivedAt,
      }).execute();
    }
  }

  public async findById(id: string): Promise<CreditAccount | null> {
    const row = await this.db.selectFrom('credit_accounts').selectAll().where('id', '=', id).executeTakeFirst();
    if (row === undefined) { return null; }
    const account = new CreditAccount(
      CreditAccountId.of(row.id), BusinessId.of(row.business_id), StoreId.of(row.store_id),
      row.customer_name, row.customer_email, Money.fromString(row.credit_limit, row.currency),
      row.currency, row.created_at,
    );
    const charges = await this.db.selectFrom('credit_charges').selectAll().where('credit_account_id', '=', id).execute();
    for (const c of charges) {
      account.charges.push(new CreditCharge(c.id, c.sale_id, Money.fromString(c.amount, row.currency), c.charged_at));
    }
    const payments = await this.db.selectFrom('credit_payments').selectAll().where('credit_account_id', '=', id).execute();
    for (const p of payments) {
      account.payments.push(new CreditPayment(p.id, Money.fromString(p.amount, row.currency), p.received_at, p.received_by, p.note));
    }
    account.status = row.status;
    return account;
  }

  public async listByStore(storeId: string, limit: number): Promise<CreditAccount[]> {
    const rows = await this.db.selectFrom('credit_accounts').selectAll().where('store_id', '=', storeId).limit(limit).execute();
    const result: CreditAccount[] = [];
    for (const r of rows) {
      const account = await this.findById(r.id);
      if (account !== null) { result.push(account); }
    }
    return result;
  }
}

/** Consultas de reportes gerenciales (read side). */
export class PgReportsQuery implements ReportsQueryPort {
  public constructor(private readonly db: Db) {}

  public async salesSummary(storeId: string, from: string, to: string): Promise<SalesSummaryReport> {
    const rows = await this.db.selectFrom('sales').selectAll()
      .where('store_id', '=', storeId)
      .where('issued_at', '>=', from)
      .where('issued_at', '<=', to)
      .execute();
    let total = new Decimal0('0.0000');
    let refunds = new Decimal0('0.0000');
    let count = 0;
    let refundCount = 0;
    for (const r of rows) {
      if (r.status === 'REFUNDED') {
        refunds = refunds.add(r.total);
        refundCount += 1;
      } else {
        total = total.add(r.total);
        count += 1;
      }
    }
    const net = total.subtract(refunds.toString());
    const average: string = rows.length > 0 ? net.divide(rows.length).toString() : '0.0000';
    return {
      storeId, from, to, currency: rows[0]?.currency ?? 'MXN',
      totalSales: total.toString(), totalRefunds: refunds.toString(),
      netRevenue: net.toString(), saleCount: rows.length, averageTicket: average,
    };
  }

  public async lowStockAlerts(businessId: string): Promise<readonly { sku: string; locationId: string; quantity: number; reorderPoint: number }[]> {
    const rows = await this.db
      .selectFrom('stock_levels')
      .innerJoin('product_variants', 'product_variants.id', 'stock_levels.variant_id')
      .innerJoin('products', 'products.id', 'product_variants.product_id')
      .innerJoin('locations', 'locations.id', 'stock_levels.location_id')
      .select(['product_variants.sku', 'stock_levels.location_id', 'stock_levels.quantity', 'stock_levels.reorder_point'])
      .where('products.business_id', '=', businessId)
      .where((eb) => eb('stock_levels.quantity', '<=', eb.ref('stock_levels.reorder_point')))
      .execute();
    return rows.map((r) => ({ sku: r.sku, locationId: r.location_id, quantity: r.quantity, reorderPoint: r.reorder_point }));
  }
}

/** Ayuda mínima para sumar columnas NUMERIC como string con decimal.js
 *  (regla: ninguna aritmética monetaria con flotantes). */
class Decimal0 {
  private readonly d: Decimal;
  public constructor(value: string) { this.d = new Decimal(value); }
  public add(other: string): Decimal0 { return new Decimal0(this.d.plus(new Decimal(other)).toFixed(4)); }
  public subtract(other: string): Decimal0 { return new Decimal0(this.d.minus(new Decimal(other)).toFixed(4)); }
  public divide(n: number): Decimal0 { return new Decimal0(this.d.dividedBy(n).toDecimalPlaces(4).toFixed(4)); }
  public toString(): string { return this.d.toFixed(4); }
}
