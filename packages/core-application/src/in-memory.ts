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
 * Adaptadores IN-MEMORY de los puertos de aplicación.
 * Se usan en pruebas unitarias y en desarrollo sin base de datos.
 * En producción: packages/infrastructure-db (PostgreSQL/Kysely).
 */

import {
  Business, Store, Location, Register, Currency as CurrencyEntity, Product, PriceList,
  StockLevel, Sale, CashSession, CreditAccount, User, Money,
  type UserRole,
} from '@cig-pos/core-domain';
import type {
  CatalogRepository, CreditRepository, OrganizationRepository, SalesRepository, UserRepository,
  ReportsQueryPort, SalesSummaryReport, SetupTokenStore, PasswordHasher, SessionTokenService,
} from './ports.js';

/** Repositorio de usuarios en memoria. */
export class InMemoryUserRepository implements UserRepository {
  private readonly byId: Map<string, User> = new Map();
  private readonly byEmail: Map<string, string> = new Map();

  public async findById(userId: string): Promise<User | null> {
    return this.byId.get(userId) ?? null;
  }

  public async findByEmail(email: string): Promise<User | null> {
    const id = this.byEmail.get(email);
    return id !== undefined ? (this.byId.get(id) ?? null) : null;
  }

  public async countAll(): Promise<number> {
    return this.byId.size;
  }

  public async save(user: User): Promise<void> {
    this.byId.set(user.userId.value, user);
    this.byEmail.set(user.email, user.userId.value);
  }
}

/** Repositorio de organización en memoria. */
export class InMemoryOrganizationRepository implements OrganizationRepository {
  public readonly businesses: Map<string, Business> = new Map();
  public readonly stores: Map<string, Store> = new Map();
  public readonly locations: Map<string, Location> = new Map();
  public readonly registers: Map<string, Register> = new Map();
  public readonly currencies: Map<string, CurrencyEntity> = new Map();

  public async saveBusiness(b: Business): Promise<void> { this.businesses.set(b.businessId.value, b); }
  public async findBusinessById(id: string): Promise<Business | null> { return this.businesses.get(id) ?? null; }
  public async listBusinesses(): Promise<Business[]> { return [...this.businesses.values()]; }

  public async saveStore(s: Store): Promise<void> { this.stores.set(s.storeId.value, s); }
  public async findStoreById(id: string): Promise<Store | null> { return this.stores.get(id) ?? null; }
  public async listStoresByBusiness(businessId: string): Promise<Store[]> {
    return [...this.stores.values()].filter((s: Store): boolean => s.businessId.value === businessId);
  }

  public async saveLocation(l: Location): Promise<void> { this.locations.set(l.locationId.value, l); }
  public async findLocationById(id: string): Promise<Location | null> { return this.locations.get(id) ?? null; }
  public async listLocationsByStore(storeId: string): Promise<Location[]> {
    return [...this.locations.values()].filter((l: Location): boolean => l.storeId.value === storeId);
  }

  public async saveRegister(r: Register): Promise<void> { this.registers.set(r.registerId.value, r); }
  public async findRegisterById(id: string): Promise<Register | null> { return this.registers.get(id) ?? null; }
  public async listRegistersByStore(storeId: string): Promise<Register[]> {
    return [...this.registers.values()].filter((r: Register): boolean => r.storeId.value === storeId);
  }

  public async saveCurrency(c: CurrencyEntity): Promise<void> { this.currencies.set(`${c.businessId.value}:${c.code}`, c); }
  public async findCurrency(businessId: string, code: string): Promise<CurrencyEntity | null> {
    return this.currencies.get(`${businessId}:${code}`) ?? null;
  }
  public async listCurrencies(businessId: string): Promise<CurrencyEntity[]> {
    return [...this.currencies.values()].filter((c: CurrencyEntity): boolean => c.businessId.value === businessId);
  }
}

/** Repositorio de catálogo en memoria. */
export class InMemoryCatalogRepository implements CatalogRepository {
  public readonly products: Map<string, Product> = new Map();
  public readonly priceLists: Map<string, PriceList> = new Map();
  public readonly stocks: Map<string, StockLevel> = new Map();
  /** Índice sku → productId por negocio. */
  public readonly skuIndex: Map<string, string> = new Map();

  public async saveProduct(p: Product): Promise<void> {
    this.products.set(p.productId.value, p);
    for (const v of p.variants) {
      this.skuIndex.set(`${p.businessId.value}:${v.sku}`, v.variantId.value);
    }
  }

  public async findProductById(id: string): Promise<Product | null> { return this.products.get(id) ?? null; }

  public async listProducts(businessId: string, limit: number, offset: number): Promise<Product[]> {
    const all = [...this.products.values()].filter((p: Product): boolean => p.businessId.value === businessId);
    return all.slice(offset, offset + limit);
  }

  public async findVariantBySku(businessId: string, sku: string): Promise<{ product: Product; variantId: string } | null> {
    const variantId = this.skuIndex.get(`${businessId}:${sku}`);
    if (variantId === undefined) { return null; }
    for (const p of this.products.values()) {
      const v = p.variants.find((x) => x.variantId.value === variantId);
      if (v !== undefined) { return { product: p, variantId: v.variantId.value }; }
    }
    return null;
  }

  public async findProductByVariantId(variantId: string): Promise<Product | null> {
    for (const p of this.products.values()) {
      if (p.variants.some((v) => v.variantId.value === variantId)) {
        return p;
      }
    }
    return null;
  }

  public async savePriceList(l: PriceList): Promise<void> { this.priceLists.set(l.priceListId.value, l); }
  public async findPriceListById(id: string): Promise<PriceList | null> { return this.priceLists.get(id) ?? null; }
  public async listPriceLists(businessId: string): Promise<PriceList[]> {
    return [...this.priceLists.values()].filter((l: PriceList): boolean => l.businessId.value === businessId);
  }

  public async findStock(variantId: string, locationId: string): Promise<StockLevel | null> {
    return this.stocks.get(`${variantId}:${locationId}`) ?? null;
  }

  public async listStockByLocation(locationId: string): Promise<StockLevel[]> {
    return [...this.stocks.values()].filter((s: StockLevel): boolean => s.locationId === locationId);
  }

  public async saveStock(level: StockLevel): Promise<void> {
    this.stocks.set(`${level.variantId.value}:${level.locationId}`, level);
  }
}

/** Repositorio de ventas y sesiones de caja en memoria. */
export class InMemorySalesRepository implements SalesRepository {
  public readonly sales: Map<string, Sale> = new Map();
  public readonly sessions: Map<string, CashSession> = new Map();
  private zCounters: Map<string, number> = new Map();

  public async save(sale: Sale): Promise<void> { this.sales.set(sale.saleId.value, sale); }
  public async findById(saleId: string): Promise<Sale | null> { return this.sales.get(saleId) ?? null; }
  public async listByCashSession(cashSessionId: string): Promise<Sale[]> {
    return [...this.sales.values()].filter((s: Sale): boolean => s.cashSessionId.value === cashSessionId);
  }
  public async listByStoreAndDateRange(storeId: string, from: string, to: string, limit: number): Promise<Sale[]> {
    return [...this.sales.values()]
      .filter((s: Sale): boolean => s.storeId.value === storeId && s.issuedAt >= from && s.issuedAt <= to)
      .slice(0, limit);
  }

  public async saveCashSession(session: CashSession): Promise<void> { this.sessions.set(session.cashSessionId.value, session); }
  public async findCashSessionById(id: string): Promise<CashSession | null> { return this.sessions.get(id) ?? null; }
  public async findOpenSessionByRegister(registerId: string): Promise<CashSession | null> {
    for (const s of this.sessions.values()) {
      if (s.registerId.value === registerId && s.status === 'OPEN') { return s; }
    }
    return null;
  }
  public async nextZReportNumber(registerId: string): Promise<number> {
    const current = this.zCounters.get(registerId) ?? 0;
    const next = current + 1;
    this.zCounters.set(registerId, next);
    return next;
  }
}

/** Repositorio de crédito en memoria. */
export class InMemoryCreditRepository implements CreditRepository {
  public readonly accounts: Map<string, CreditAccount> = new Map();

  public async save(account: CreditAccount): Promise<void> { this.accounts.set(account.creditAccountId.value, account); }
  public async findById(id: string): Promise<CreditAccount | null> { return this.accounts.get(id) ?? null; }
  public async listByStore(storeId: string, limit: number): Promise<CreditAccount[]> {
    return [...this.accounts.values()]
      .filter((a: CreditAccount): boolean => a.storeId.value === storeId)
      .slice(0, limit);
  }
}

/**
 * Store del SETUP_TOKEN en memoria (hash SHA-256 del token + expiración).
 * La comparación timing-safe la hace el caso de uso con token-compare.
 */
export class InMemorySetupTokenStore implements SetupTokenStore {
  private consumed: boolean = false;

  public constructor(
    private readonly tokenHash: string,
    public readonly validityMs: number = 15 * 60 * 1000,
  ) {}

  public async activeTokenHash(): Promise<string | null> {
    return this.consumed ? null : this.tokenHash;
  }

  public async consume(): Promise<void> {
    this.consumed = true;
  }
}

/** Hasher de contraseñas en memoria (NO usar en producción). */
export class InMemoryPasswordHasher implements PasswordHasher {
  public async hash(plain: string): Promise<string> {
    return `inm$${plain.length}$${Buffer.from(plain, 'utf8').toString('base64')}`;
  }

  public async verify(plain: string, hash: string): Promise<boolean> {
    return hash === `inm$${plain.length}$${Buffer.from(plain, 'utf8').toString('base64')}`;
  }
}

/** Servicio de tokens de sesión en memoria (NO usar en producción). */
export class InMemorySessionTokens implements SessionTokenService {
  private counter: number = 0;
  private readonly issued: Map<string, { userId: string; role: UserRole; businessId: string }> = new Map();

  public async issue(payload: { userId: string; role: UserRole; businessId: string }): Promise<string> {
    this.counter += 1;
    const token = `tok-${this.counter}`;
    this.issued.set(token, payload);
    return token;
  }

  public async verify(token: string): Promise<{ userId: string; role: UserRole; businessId: string } | null> {
    return this.issued.get(token) ?? null;
  }
}

/** Consulta de reportes en memoria (para pruebas). */
export class InMemoryReportsQuery implements ReportsQueryPort {
  public constructor(
    private readonly salesRepo: InMemorySalesRepository,
    private readonly catalogRepo: InMemoryCatalogRepository,
  ) {}

  public async salesSummary(storeId: string, from: string, to: string): Promise<SalesSummaryReport> {
    const sales = await this.salesRepo.listByStoreAndDateRange(storeId, from, to, 10000);
    let total = Money.fromString('0.0000', 'MXN');
    let refunds = Money.fromString('0.0000', 'MXN');
    for (const s of sales) {
      if (s.status === 'REFUNDED') {
        refunds = refunds.add(s.total());
      } else {
        total = total.add(s.total());
      }
    }
    const netCount = sales.filter((s: Sale): boolean => s.status !== 'REFUNDED').length;
    const net = total.subtract(refunds);
    const average = netCount > 0 ? net.divide(netCount) : Money.fromString('0.0000', 'MXN');
    return {
      storeId,
      from,
      to,
      currency: 'MXN',
      totalSales: total.toString(),
      totalRefunds: refunds.toString(),
      netRevenue: net.toString(),
      saleCount: sales.length,
      averageTicket: average.toString(),
    };
  }

  public async lowStockAlerts(_businessId: string): Promise<readonly { sku: string; locationId: string; quantity: number; reorderPoint: number }[]> {
    const alerts: { sku: string; locationId: string; quantity: number; reorderPoint: number }[] = [];
    for (const level of this.catalogRepo.stocks.values()) {
      if (level.isLow()) {
        alerts.push({
          sku: level.variantId.value,
          locationId: level.locationId,
          quantity: level.quantity,
          reorderPoint: level.reorderPoint,
        });
      }
    }
    return alerts;
  }
}
