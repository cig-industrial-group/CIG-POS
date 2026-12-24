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

// Esquema Kysely tipado (PostgreSQL puro; SQLite prohibido).
export type {
  CigDatabase, Numeric, TimestampTz, JsonColumn,
  BusinessesTable, StoresTable, LocationsTable, RegistersTable, CurrenciesTable,
  UsersTable, ProductsTable, ProductVariantsTable, PriceListsTable, PriceListItemsTable,
  StockLevelsTable, SalesTable, SaleLinesTable, SalePaymentsTable, CashSessionsTable,
  CashMovementsTable, CreditAccountsTable, CreditChargesTable, CreditPaymentsTable,
  DomainEventsTable, SetupStateTable, SchemaMigrationsTable,
} from './schema.js';

// Conexión.
export { createKysely, dbConfigFromEnv } from './connection.js';
export type { DbConfig } from './connection.js';

// Migraciones idempotentes.
export { runMigrations, listAppliedMigrations } from './migrations.js';
export type { AppliedMigration } from './migrations.js';

// Repositorios (implementaciones de puertos de core-application).
export { PgOrganizationRepository, PgUserRepository } from './repositories-organization.js';
export {
  PgCatalogRepository, PgSalesRepository, PgCreditRepository, PgReportsQuery,
} from './repositories-pos.js';
export { PgSetupTokenStore, PgEventStoreBus, SETUP_TOKEN_VALIDITY_MS } from './setup-token-store.js';
