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

// Puertos (interfaces) — corazón de la arquitectura hexagonal.
export type {
  Clock, IdGenerator, UserRepository, OrganizationRepository, CatalogRepository,
  SalesRepository, CreditRepository, EventBus, PasswordHasher, SessionTokenService,
  SetupTokenStore, ReportsQueryPort, SalesSummaryReport,
} from './ports.js';

// DTOs validados con Zod.
export * from './dtos.js';

// Comparación timing-safe (regla de la especificación para SETUP_TOKEN).
export { timingSafeEqualHex, sha256Hex, safeEqualStrings } from './token-compare.js';

// Casos de uso.
export { GetSetupStatusUseCase, CompleteSetupUseCase, LoginUseCase } from './use-cases/setup.js';
export {
  CreateStoreUseCase, CreateLocationUseCase, CreateRegisterUseCase, CreateCurrencyUseCase,
  ListStoresUseCase, ListLocationsUseCase, ListRegistersUseCase,
} from './use-cases/organization.js';
export {
  CreateProductUseCase, CreatePriceListUseCase, SetPriceUseCase, AdjustStockUseCase, GetStockUseCase,
} from './use-cases/catalog.js';
export {
  CreateSaleUseCase, OpenCashSessionUseCase, GetXReportUseCase, CloseCashSessionUseCase,
  RecordCashMovementUseCase, RefundSaleUseCase,
} from './use-cases/sales.js';
export {
  CreateCreditAccountUseCase, RegisterCreditPaymentUseCase, GetCreditAccountUseCase,
  GetSalesSummaryUseCase, GetLowStockAlertsUseCase,
} from './use-cases/credit-reports.js';

// Implementaciones en memoria (pruebas/desarrollo).
export { InMemoryEventBus, SystemClock, CryptoIdGenerator } from './event-bus.js';
export type { EventHandler } from './event-bus.js';
export {
  InMemoryUserRepository, InMemoryOrganizationRepository, InMemoryCatalogRepository,
  InMemorySalesRepository, InMemoryCreditRepository, InMemorySetupTokenStore,
  InMemoryPasswordHasher, InMemorySessionTokens, InMemoryReportsQuery,
} from './in-memory.js';
