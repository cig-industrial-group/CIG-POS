-- LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS
--
-- Titular de todos los derechos: © 2026 Emmanuel Caballero De La Rosa
-- (Tijuana, Baja California, México).
-- Contacto: caballeroemmanuel966@gmail.com · emmanuel@emmanuel-mx.com
--
-- Queda ESTRICTAMENTE PROHIBIDO copiar, modificar, distribuir, sublicenciar,
-- vender, explotar comercialmente, realizar ingeniería inversa, descompilar
-- o desensamblar este software, así como eliminar u ocultar este aviso,
-- sin autorización previa, expresa y por escrito del titular.
-- Ver LICENSE.md para el texto completo de la licencia.

-- Migración 0001: esquema inicial de CIG POS.
-- 100% IDEMPOTENTE: usa IF NOT EXISTS / ON CONFLICT DO NOTHING.
-- REGLA: todas las columnas monetarias son NUMERIC(19,4).

CREATE TABLE IF NOT EXISTS businesses (
  id            UUID PRIMARY KEY,
  legal_name    VARCHAR(200) NOT NULL,
  tax_id        VARCHAR(50),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stores (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name          VARCHAR(150) NOT NULL,
  address       VARCHAR(500),
  phone         VARCHAR(30),
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stores_business ON stores(business_id);

CREATE TABLE IF NOT EXISTS locations (
  id            UUID PRIMARY KEY,
  store_id      UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  name          VARCHAR(150) NOT NULL,
  kind          VARCHAR(20) NOT NULL CHECK (kind IN ('SALES_FLOOR','WAREHOUSE','STORAGE_ROOM')),
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_locations_store ON locations(store_id);

CREATE TABLE IF NOT EXISTS registers (
  id            UUID PRIMARY KEY,
  store_id      UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  location_id   UUID NOT NULL REFERENCES locations(id),
  name          VARCHAR(100) NOT NULL,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_registers_store ON registers(store_id);

CREATE TABLE IF NOT EXISTS currencies (
  id                     UUID PRIMARY KEY,
  business_id            UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  code                   CHAR(3) NOT NULL CHECK (code ~ '^[A-Z]{3}$'),
  name                   VARCHAR(100) NOT NULL,
  symbol                 VARCHAR(8) NOT NULL,
  exchange_rate_to_base  NUMERIC(19,4) NOT NULL CHECK (exchange_rate_to_base > 0),
  is_base                BOOLEAN NOT NULL DEFAULT FALSE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_id, code)
);

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  email         VARCHAR(254) NOT NULL UNIQUE,
  full_name     VARCHAR(200) NOT NULL,
  role          VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN','MANAGER','CASHIER','AUDITOR')),
  password_hash VARCHAR(300) NOT NULL,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name          VARCHAR(200) NOT NULL,
  category      VARCHAR(100),
  taxable       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_products_business ON products(business_id);

CREATE TABLE IF NOT EXISTS product_variants (
  id            UUID PRIMARY KEY,
  product_id    UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku           VARCHAR(40) NOT NULL,
  attributes    JSONB NOT NULL DEFAULT '{}'::jsonb,
  reorder_point INTEGER NOT NULL DEFAULT 0 CHECK (reorder_point >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, sku)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_variants_sku ON product_variants(sku);

CREATE TABLE IF NOT EXISTS price_lists (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name          VARCHAR(100) NOT NULL,
  currency      CHAR(3) NOT NULL,
  is_default    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_price_lists_business ON price_lists(business_id);

CREATE TABLE IF NOT EXISTS price_list_items (
  price_list_id UUID NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
  variant_id    UUID NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  price         NUMERIC(19,4) NOT NULL CHECK (price >= 0),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (price_list_id, variant_id)
);

CREATE TABLE IF NOT EXISTS stock_levels (
  variant_id    UUID NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  location_id   UUID NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  quantity      INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reorder_point INTEGER NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (variant_id, location_id)
);
CREATE INDEX IF NOT EXISTS idx_stock_location ON stock_levels(location_id);

CREATE TABLE IF NOT EXISTS credit_accounts (
  id             UUID PRIMARY KEY,
  business_id    UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  store_id       UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  customer_name  VARCHAR(200) NOT NULL,
  customer_email VARCHAR(254),
  credit_limit   NUMERIC(19,4) NOT NULL CHECK (credit_limit >= 0),
  currency       CHAR(3) NOT NULL,
  status         VARCHAR(12) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','CLOSED')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_credit_accounts_store ON credit_accounts(store_id);

CREATE TABLE IF NOT EXISTS cash_sessions (
  id               UUID PRIMARY KEY,
  business_id      UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  store_id         UUID NOT NULL REFERENCES stores(id),
  register_id      UUID NOT NULL REFERENCES registers(id),
  opened_by        UUID NOT NULL REFERENCES users(id),
  currency         CHAR(3) NOT NULL,
  status           VARCHAR(10) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  opening_float    NUMERIC(19,4) NOT NULL CHECK (opening_float >= 0),
  opened_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at        TIMESTAMPTZ,
  counted_cash     NUMERIC(19,4),
  z_report_number  INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_sessions_open
  ON cash_sessions(register_id) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS idx_cash_sessions_register ON cash_sessions(register_id);

CREATE TABLE IF NOT EXISTS cash_movements (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cash_session_id  UUID NOT NULL REFERENCES cash_sessions(id) ON DELETE CASCADE,
  type             VARCHAR(15) NOT NULL CHECK (type IN ('SALE_CASH','REFUND_CASH','CASH_IN','CASH_OUT','OPENING_FLOAT')),
  amount           NUMERIC(19,4) NOT NULL CHECK (amount >= 0),
  reason           VARCHAR(200),
  occurred_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cash_movements_session ON cash_movements(cash_session_id);

CREATE TABLE IF NOT EXISTS sales (
  id                UUID PRIMARY KEY,
  business_id       UUID NOT NULL REFERENCES businesses(id),
  store_id          UUID NOT NULL REFERENCES stores(id),
  register_id       UUID NOT NULL REFERENCES registers(id),
  cash_session_id   UUID NOT NULL REFERENCES cash_sessions(id),
  cashier_id        UUID NOT NULL,
  currency          CHAR(3) NOT NULL,
  status            VARCHAR(20) NOT NULL DEFAULT 'COMPLETED'
                    CHECK (status IN ('COMPLETED','REFUNDED','PARTIALLY_REFUNDED','VOIDED')),
  net_total         NUMERIC(19,4) NOT NULL,
  tax_total         NUMERIC(19,4) NOT NULL,
  total             NUMERIC(19,4) NOT NULL,
  credit_account_id UUID REFERENCES credit_accounts(id),
  issued_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sales_store_date ON sales(store_id, issued_at);
CREATE INDEX IF NOT EXISTS idx_sales_session ON sales(cash_session_id);

CREATE TABLE IF NOT EXISTS sale_lines (
  id            UUID PRIMARY KEY,
  sale_id       UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  variant_id    UUID NOT NULL REFERENCES product_variants(id),
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  unit_price    NUMERIC(19,4) NOT NULL CHECK (unit_price >= 0),
  discount      NUMERIC(19,4) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  tax_rate_bps  INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps BETWEEN 0 AND 10000),
  line_total    NUMERIC(19,4) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sale_lines_sale ON sale_lines(sale_id);

CREATE TABLE IF NOT EXISTS sale_payments (
  id           UUID PRIMARY KEY,
  sale_id      UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  tender_type  VARCHAR(10) NOT NULL CHECK (tender_type IN ('CASH','CARD','TRANSFER','CREDIT')),
  amount       NUMERIC(19,4) NOT NULL CHECK (amount >= 0),
  reference    VARCHAR(100),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sale_payments_sale ON sale_payments(sale_id);

CREATE TABLE IF NOT EXISTS credit_charges (
  id                 UUID PRIMARY KEY,
  credit_account_id  UUID NOT NULL REFERENCES credit_accounts(id) ON DELETE CASCADE,
  sale_id            UUID NOT NULL REFERENCES sales(id),
  amount             NUMERIC(19,4) NOT NULL CHECK (amount > 0),
  charged_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_credit_charges_account ON credit_charges(credit_account_id);

CREATE TABLE IF NOT EXISTS credit_payments (
  id                 UUID PRIMARY KEY,
  credit_account_id  UUID NOT NULL REFERENCES credit_accounts(id) ON DELETE CASCADE,
  amount             NUMERIC(19,4) NOT NULL CHECK (amount > 0),
  received_by        UUID NOT NULL,
  note               VARCHAR(300),
  received_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_credit_payments_account ON credit_payments(credit_account_id);

CREATE TABLE IF NOT EXISTS domain_events (
  id            BIGSERIAL PRIMARY KEY,
  event_name    VARCHAR(60) NOT NULL,
  aggregate_id  VARCHAR(80) NOT NULL,
  payload       JSONB NOT NULL,
  occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_domain_events_name ON domain_events(event_name);

CREATE TABLE IF NOT EXISTS setup_state (
  id                         INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  setup_token_hash           CHAR(64),
  setup_token_generated_at   TIMESTAMPTZ,
  setup_completed            BOOLEAN NOT NULL DEFAULT FALSE
);
INSERT INTO setup_state (id, setup_token_hash, setup_token_generated_at, setup_completed)
VALUES (1, NULL, NULL, FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS schema_migrations (
  id          INTEGER PRIMARY KEY,
  name        VARCHAR(200) NOT NULL,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
