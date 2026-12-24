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
 * PUERTOS (interfaces) de la capa de aplicación — arquitectura hexagonal.
 * Los adaptadores (infrastructure-db, apps/api) implementan estas interfaces.
 * La aplicación NUNCA depende de frameworks ni de la base de datos.
 */

import type {
  Sale, CashSession, CreditAccount, Product, PriceList, Business, Store, Location,
  Register, User, Currency, StockLevel, CigDomainEvent, UserRole,
} from '@cig-pos/core-domain';

/** Reloj del sistema (puerto para inyectar tiempo en pruebas). */
export interface Clock {
  now(): Date;
  isoNow(): string;
}

/** Generador de IDs (puerto para inyectar en pruebas). */
export interface IdGenerator {
  uuid(): string;
}

/** Puerto: persistencia de usuarios. */
export interface UserRepository {
  findById(userId: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  countAll(): Promise<number>;
  save(user: User): Promise<void>;
}

/** Puerto: persistencia de organización (Business/Store/Location/Register/Currency). */
export interface OrganizationRepository {
  saveBusiness(b: Business): Promise<void>;
  findBusinessById(id: string): Promise<Business | null>;
  listBusinesses(): Promise<Business[]>;

  saveStore(s: Store): Promise<void>;
  findStoreById(id: string): Promise<Store | null>;
  listStoresByBusiness(businessId: string): Promise<Store[]>;

  saveLocation(l: Location): Promise<void>;
  findLocationById(id: string): Promise<Location | null>;
  listLocationsByStore(storeId: string): Promise<Location[]>;

  saveRegister(r: Register): Promise<void>;
  findRegisterById(id: string): Promise<Register | null>;
  listRegistersByStore(storeId: string): Promise<Register[]>;

  saveCurrency(c: Currency): Promise<void>;
  findCurrency(businessId: string, code: string): Promise<Currency | null>;
  listCurrencies(businessId: string): Promise<Currency[]>;
}

/** Puerto: persistencia de catálogo. */
export interface CatalogRepository {
  saveProduct(p: Product): Promise<void>;
  findProductById(id: string): Promise<Product | null>;
  listProducts(businessId: string, limit: number, offset: number): Promise<Product[]>;
  findVariantBySku(businessId: string, sku: string): Promise<{ product: Product; variantId: string } | null>;
  /** Busca el producto dueño de una variante por su variantId (sin negocio conocido). */
  findProductByVariantId(variantId: string): Promise<Product | null>;

  savePriceList(l: PriceList): Promise<void>;
  findPriceListById(id: string): Promise<PriceList | null>;
  listPriceLists(businessId: string): Promise<PriceList[]>;

  findStock(variantId: string, locationId: string): Promise<StockLevel | null>;
  listStockByLocation(locationId: string): Promise<StockLevel[]>;
  saveStock(level: StockLevel): Promise<void>;
}

/** Puerto: persistencia de ventas y sesiones de caja. */
export interface SalesRepository {
  save(sale: Sale): Promise<void>;
  findById(saleId: string): Promise<Sale | null>;
  listByCashSession(cashSessionId: string): Promise<Sale[]>;
  listByStoreAndDateRange(storeId: string, from: string, to: string, limit: number): Promise<Sale[]>;

  saveCashSession(session: CashSession): Promise<void>;
  findCashSessionById(id: string): Promise<CashSession | null>;
  findOpenSessionByRegister(registerId: string): Promise<CashSession | null>;
  nextZReportNumber(registerId: string): Promise<number>;
}

/** Puerto: persistencia de cuentas por cobrar. */
export interface CreditRepository {
  save(account: CreditAccount): Promise<void>;
  findById(id: string): Promise<CreditAccount | null>;
  listByStore(storeId: string, limit: number): Promise<CreditAccount[]>;
}

/** Puerto: bus de eventos de dominio (arquitectura basada en eventos). */
export interface EventBus {
  publish(event: CigDomainEvent): Promise<void>;
  publishAll(events: readonly CigDomainEvent[]): Promise<void>;
}

/** Puerto: hash de contraseñas (scrypt en el adaptador de API). */
export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hash: string): Promise<boolean>;
}

/** Puerto: emisión/validación de tokens de sesión (JWT en el adaptador). */
export interface SessionTokenService {
  issue(payload: { userId: string; role: UserRole; businessId: string }): Promise<string>;
  verify(token: string): Promise<{ userId: string; role: UserRole; businessId: string } | null>;
}

/** Puerto: store del SETUP_TOKEN (comparación timing-safe en el adaptador). */
export interface SetupTokenStore {
  /** Devuelve el hash del token activo o null si ya se usó / no existe. */
  activeTokenHash(): Promise<string | null>;
  /** Marca el token como consumido. */
  consume(): Promise<void>;
  /** Validez en milisegundos desde la generación. */
  readonly validityMs: number;
}

/** DTO de reporte gerencial. */
export interface SalesSummaryReport {
  readonly storeId: string;
  readonly from: string;
  readonly to: string;
  readonly currency: string;
  readonly totalSales: string;
  readonly totalRefunds: string;
  readonly netRevenue: string;
  readonly saleCount: number;
  readonly averageTicket: string;
}

/** Puerto: consultas de reportes (lado read del CQRS pragmático). */
export interface ReportsQueryPort {
  salesSummary(storeId: string, from: string, to: string): Promise<SalesSummaryReport>;
  lowStockAlerts(businessId: string): Promise<readonly { sku: string; locationId: string; quantity: number; reorderPoint: number }[]>;
}
