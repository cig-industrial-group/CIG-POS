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
 * Esquema Kysely estrictamente tipado de PostgreSQL.
 * REGLA NO NEGOCIABLE #3: TODAS las columnas monetarias son NUMERIC(19,4)
 * y en TypeScript se transportan como `string`.
 */

import type { ColumnType, Generated } from 'kysely';

/** NUMERIC(19,4) → string (lectura y escritura). Nunca number. */
export type Numeric = ColumnType<string, string, string>;

/** TIMESTAMPTZ → string ISO. */
export type TimestampTz = ColumnType<string, string, string>;

/** JSONB tipeado como unknown: se valida en la frontera del repositorio. */
export type JsonColumn = ColumnType<unknown, unknown, unknown>;

/** Interfaz de tabla: businesses. */
export interface BusinessesTable {
  id: string;
  legal_name: string;
  tax_id: string | null;
  created_at: TimestampTz;
}

export interface StoresTable {
  id: string;
  business_id: string;
  name: string;
  address: string | null;
  phone: string | null;
 active: boolean;
  created_at: TimestampTz;
}

export interface LocationsTable {
  id: string;
  store_id: string;
  name: string;
  kind: 'SALES_FLOOR' | 'WAREHOUSE' | 'STORAGE_ROOM';
  active: boolean;
  created_at: TimestampTz;
}

export interface RegistersTable {
  id: string;
  store_id: string;
  location_id: string;
  name: string;
  active: boolean;
  created_at: TimestampTz;
}

export interface CurrenciesTable {
  id: string;
  business_id: string;
  code: string;
  name: string;
  symbol: string;
  exchange_rate_to_base: Numeric;
  is_base: boolean;
  created_at: TimestampTz;
}

export interface UsersTable {
  id: string;
  business_id: string;
  email: string;
  full_name: string;
  role: 'ADMIN' | 'MANAGER' | 'CASHIER' | 'AUDITOR';
  password_hash: string;
  active: boolean;
  created_at: TimestampTz;
}

export interface ProductsTable {
  id: string;
  business_id: string;
  name: string;
  category: string | null;
  taxable: boolean;
  created_at: TimestampTz;
}

export interface ProductVariantsTable {
  id: string;
  product_id: string;
  sku: string;
  attributes: JsonColumn;
  reorder_point: number;
  created_at: TimestampTz;
}

export interface PriceListsTable {
  id: string;
  business_id: string;
  name: string;
  currency: string;
  is_default: boolean;
  created_at: TimestampTz;
}

export interface PriceListItemsTable {
  price_list_id: string;
  variant_id: string;
  price: Numeric;
  updated_at: TimestampTz;
}

export interface StockLevelsTable {
  variant_id: string;
  location_id: string;
  quantity: number;
  reorder_point: number;
  updated_at: TimestampTz;
}

export interface SalesTable {
  id: string;
  business_id: string;
  store_id: string;
  register_id: string;
  cash_session_id: string;
  cashier_id: string;
  currency: string;
  status: 'COMPLETED' | 'REFUNDED' | 'PARTIALLY_REFUNDED' | 'VOIDED';
  net_total: Numeric;
  tax_total: Numeric;
  total: Numeric;
  credit_account_id: string | null;
  issued_at: TimestampTz;
}

export interface SaleLinesTable {
  id: string;
  sale_id: string;
  variant_id: string;
  quantity: number;
  unit_price: Numeric;
  discount: Numeric;
  tax_rate_bps: number;
  line_total: Numeric;
}

export interface SalePaymentsTable {
  id: string;
  sale_id: string;
  tender_type: 'CASH' | 'CARD' | 'TRANSFER' | 'CREDIT';
  amount: Numeric;
  reference: string | null;
  created_at: TimestampTz;
}

export interface CashSessionsTable {
  id: string;
  business_id: string;
  store_id: string;
  register_id: string;
  opened_by: string;
  currency: string;
  status: 'OPEN' | 'CLOSED';
  opening_float: Numeric;
  opened_at: TimestampTz;
  closed_at: TimestampTz | null;
  counted_cash: Numeric | null;
  z_report_number: number | null;
}

export interface CashMovementsTable {
  id: string;
  cash_session_id: string;
  type: 'SALE_CASH' | 'REFUND_CASH' | 'CASH_IN' | 'CASH_OUT' | 'OPENING_FLOAT';
  amount: Numeric;
  reason: string | null;
  occurred_at: TimestampTz;
}

export interface CreditAccountsTable {
  id: string;
  business_id: string;
  store_id: string;
  customer_name: string;
  customer_email: string | null;
  credit_limit: Numeric;
  currency: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
  created_at: TimestampTz;
}

export interface CreditChargesTable {
  id: string;
  credit_account_id: string;
  sale_id: string;
  amount: Numeric;
  charged_at: TimestampTz;
}

export interface CreditPaymentsTable {
  id: string;
  credit_account_id: string;
  amount: Numeric;
  received_by: string;
  note: string | null;
  received_at: TimestampTz;
}

export interface DomainEventsTable {
  /** BIGSERIAL generado por la BD: solo lectura. */
  id: Generated<number>;
  event_name: string;
  aggregate_id: string;
  payload: JsonColumn;
  occurred_at: TimestampTz;
}

export interface SetupStateTable {
  id: number;
  setup_token_hash: string | null;
  setup_token_generated_at: TimestampTz | null;
  setup_completed: boolean;
}

export interface SchemaMigrationsTable {
  id: number;
  name: string;
  applied_at: TimestampTz;
}

/** Base de datos completa (Database interface de Kysely). */
export interface CigDatabase {
  businesses: BusinessesTable;
  stores: StoresTable;
  locations: LocationsTable;
  registers: RegistersTable;
  currencies: CurrenciesTable;
  users: UsersTable;
  products: ProductsTable;
  product_variants: ProductVariantsTable;
  price_lists: PriceListsTable;
  price_list_items: PriceListItemsTable;
  stock_levels: StockLevelsTable;
  sales: SalesTable;
  sale_lines: SaleLinesTable;
  sale_payments: SalePaymentsTable;
  cash_sessions: CashSessionsTable;
  cash_movements: CashMovementsTable;
  credit_accounts: CreditAccountsTable;
  credit_charges: CreditChargesTable;
  credit_payments: CreditPaymentsTable;
  domain_events: DomainEventsTable;
  setup_state: SetupStateTable;
  schema_migrations: SchemaMigrationsTable;
}
