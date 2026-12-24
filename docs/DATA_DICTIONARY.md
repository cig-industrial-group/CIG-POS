<!--
LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS

Titular de todos los derechos: © 2026 Emmanuel Caballero De La Rosa
(Tijuana, Baja California, México).
Contacto: caballeroemmanuel966@gmail.com · emmanuel@emmanuel-mx.com

Queda ESTRICTAMENTE PROHIBIDO copiar, modificar, distribuir, sublicenciar,
vender, explotar comercialmente, realizar ingeniería inversa, descompilar
o desensamblar este software, así como eliminar u ocultar este aviso,
sin autorización previa, expresa y por escrito del titular.
Ver LICENSE.md para el texto completo de la licencia.
-->

# Diccionario de datos — CIG POS (PostgreSQL)

**Regla fundamental**: TODAS las columnas monetarias son `NUMERIC(19,4)` y en
TypeScript se transportan como `string` (nunca `number`). Ver
[ADR-003](ADR/ADR-003-numeric-19-4.md).

## Tablas de organización (multitienda / multiubicación / multicaja / multimoneda)

### businesses — negocios
| Columna | Tipo | Restricciones | Descripción |
| --- | --- | --- | --- |
| id | UUID | PK | Identificador |
| legal_name | VARCHAR(200) | NOT NULL | Razón social |
| tax_id | VARCHAR(50) | | RFC / identificación fiscal |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | Alta |

### stores — tiendas
| Columna | Tipo | Restricciones | Descripción |
| --- | --- | --- | --- |
| id | UUID | PK | |
| business_id | UUID | FK businesses, CASCADE | Negocio dueño |
| name | VARCHAR(150) | NOT NULL | Nombre de tienda |
| address | VARCHAR(500) | | Dirección |
| phone | VARCHAR(30) | | Teléfono |
| active | BOOLEAN | NOT NULL DEFAULT TRUE | Vigencia |

### locations — ubicaciones
| Columna | Tipo | Restricciones | Descripción |
| --- | --- | --- | --- |
| id | UUID | PK | |
| store_id | UUID | FK stores, CASCADE | Tienda contenedora |
| name | VARCHAR(150) | NOT NULL | Piso de venta, almacén… |
| kind | VARCHAR(20) | CHECK IN (SALES_FLOOR, WAREHOUSE, STORAGE_ROOM) | Tipo |
| active | BOOLEAN | NOT NULL DEFAULT TRUE | |

### registers — cajas
| Columna | Tipo | Restricciones | Descripción |
| --- | --- | --- | --- |
| id | UUID | PK | |
| store_id | UUID | FK stores | Tienda |
| location_id | UUID | FK locations | Ubicación física de la caja |
| name | VARCHAR(100) | NOT NULL | "Caja 1" |

### currencies — monedas por negocio
| Columna | Tipo | Restricciones | Descripción |
| --- | --- | --- | --- |
| id | UUID | PK | |
| business_id | UUID | FK businesses | |
| code | CHAR(3) | CHECK ~ '^[A-Z]{3}$', UNIQUE(business_id, code) | ISO 4217 |
| name | VARCHAR(100) | NOT NULL | "Peso mexicano" |
| symbol | VARCHAR(8) | NOT NULL | "$" |
| exchange_rate_to_base | **NUMERIC(19,4)** | NOT NULL CHECK > 0 | Tasa hacia la base |
| is_base | BOOLEAN | NOT NULL DEFAULT FALSE | Moneda base del negocio |

## Seguridad

### users — usuarios
| Columna | Tipo | Restricciones | Descripción |
| --- | --- | --- | --- |
| id | UUID | PK | |
| business_id | UUID | FK businesses | |
| email | VARCHAR(254) | NOT NULL UNIQUE | Login |
| full_name | VARCHAR(200) | NOT NULL | |
| role | VARCHAR(20) | CHECK IN (ADMIN, MANAGER, CASHIER, AUDITOR) | |
| password_hash | VARCHAR(300) | NOT NULL | `scrypt$salt$hash` |
| active | BOOLEAN | NOT NULL DEFAULT TRUE | Baja lógica |

## Catálogo

### products / product_variants
`products(id UUID PK, business_id FK, name, category, taxable BOOLEAN, created_at)`.
`product_variants(id UUID PK, product_id FK CASCADE, sku VARCHAR(40) UNIQUE,
attributes JSONB, reorder_point INTEGER ≥ 0)`. El SKU es único globalmente
(índice único), como en Eleventa POS.

### price_lists / price_list_items
Listas de precios múltiples por negocio (mostrador, mayoreo, exportación).
`price_list_items(price_list_id, variant_id, price NUMERIC(19,4) ≥ 0, PK compuesta)`.

### stock_levels — inventario en tiempo real
| Columna | Tipo | Descripción |
| --- | --- | --- |
| variant_id | UUID | FK product_variants, PK compuesta |
| location_id | UUID | FK locations, PK compuesta |
| quantity | INTEGER ≥ 0 | Existencia |
| reorder_point | INTEGER | Punto de reorden (alerta low stock) |

## Ventas

### sales
| Columna | Tipo | Descripción |
| --- | --- | --- |
| id | UUID PK | |
| business_id / store_id / register_id / cash_session_id | UUID FK | Contexto |
| cashier_id | UUID | Usuario cajero |
| currency | CHAR(3) | Moneda de la venta |
| status | CHECK (COMPLETED, REFUNDED, PARTIALLY_REFUNDED, VOIDED) | |
| **net_total** | **NUMERIC(19,4)** | Suma de netos de líneas |
| **tax_total** | **NUMERIC(19,4)** | Impuestos |
| **total** | **NUMERIC(19,4)** | net_total + tax_total |
| credit_account_id | UUID NULL | Venta a crédito |
| issued_at | TIMESTAMPTZ | |

### sale_lines
`id UUID PK, sale_id FK CASCADE, variant_id FK, quantity INTEGER > 0,
unit_price NUMERIC(19,4) ≥ 0, discount NUMERIC(19,4) ≥ 0, tax_rate_bps
INTEGER 0..10000 (1 bps = 0.01%), line_total NUMERIC(19,4)`.

### sale_payments
`tender_type CHECK (CASH, CARD, TRANSFER, CREDIT), amount NUMERIC(19,4) ≥ 0, reference`.

## Caja (cortes X/Z estilo Eleventa)

### cash_sessions
| Columna | Tipo | Descripción |
| --- | --- | --- |
| id | UUID PK | |
| register_id | UUID FK | Caja |
| status | CHECK (OPEN, CLOSED) | |
| **opening_float** | **NUMERIC(19,4)** | Fondo inicial |
| **counted_cash** | **NUMERIC(19,4)** NULL | Efectivo contado al cierre |
| z_report_number | INTEGER NULL | Consecutivo de corte Z por caja |

Índice único parcial: **una sola sesión OPEN por caja**
(`UNIQUE (register_id) WHERE status = 'OPEN'`).

### cash_movements
`type CHECK (SALE_CASH, REFUND_CASH, CASH_IN, CASH_OUT, OPENING_FLOAT),
amount NUMERIC(19,4) ≥ 0, reason, occurred_at`.
El efectivo esperado = apertura + ventas − devoluciones + entradas − salidas.

## Crédito (cuentas por cobrar)

`credit_accounts(credit_limit NUMERIC(19,4), status CHECK (ACTIVE, SUSPENDED, CLOSED), …)`,
`credit_charges(amount NUMERIC(19,4) > 0)` y `credit_payments(amount NUMERIC(19,4) > 0)`.
Saldo = Σ cargos − Σ pagos; el dominio impide exceder el límite y pagar más
del saldo.

## Eventos y control

- **domain_events** (event_name, aggregate_id, payload JSONB, occurred_at):
  auditoría de toda la arquitectura basada en eventos.
- **setup_state** (fila única id=1): hash SHA-256 del SETUP_TOKEN, fecha de
  generación y `setup_completed` — el corazón del flujo /setup.
- **schema_migrations**: control de migraciones idempotentes.
