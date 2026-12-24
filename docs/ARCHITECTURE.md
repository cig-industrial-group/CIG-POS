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

# Arquitectura de CIG POS

## 1. Visión general

CIG POS implementa **Arquitectura Hexagonal (Puertos y Adaptadores)** con un
dominio puro y una capa de aplicación basada en casos de uso. La elección
responde a tres exigencias de la especificación: modularidad total,
disposición a microservicios y testabilidad sin base de datos.

```
                    ┌───────────────────────────────────┐
   HTTP/JSON        │   apps/api (Fastify :8888)        │  ADAPTADOR DE ENTRADA
  ────────────────► │   rutas · auth JWT · errores      │
                    │   Pino redact · helmet · rate     │
                    └───────────────┬───────────────────┘
                                    │ invoca
                    ┌───────────────▼───────────────────┐
                    │   core-application                │  CAPA DE APLICACIÓN
                    │   Casos de uso (interactores)     │
                    │   PUERTOS (interfaces)            │
                    │   DTOs Zod · EventBus             │
                    └───────────────┬───────────────────┘
                                    │ orquesta
                    ┌───────────────▼───────────────────┐
                    │   core-domain                     │  NÚCLEO (PURO)
                    │   Money · VOs · Agregados         │
                    │   Sale · CashSession · Credit     │
                    │   Eventos de dominio              │
                    └───────────────────────────────────┘
                                    ▲ implementado por
                    ┌───────────────┴───────────────────┐
                    │   infrastructure-db               │  ADAPTADOR DE SALIDA
                    │   Kysely + PostgreSQL :15432      │
                    │   Repositorios · Migraciones      │
                    └───────────────────────────────────┘
```

**Regla de dependencia**: las flechas solo apuntan hacia adentro.
`core-domain` no importa Fastify, Kysely, `pg` ni siquiera Zod (salvo `decimal.js`,
justificado en ADR-001). Esto permite cambiar el adaptador HTTP o el motor de
persistencia sin tocar el dominio — la definición práctica de "microservicios-ready".

## 2. Los cuatro paquetes

### 2.1 `packages/core-domain` — el núcleo puro

Contiene las reglas de negocio sin ninguna dependencia de infraestructura:

- **Value Objects**: `Money` (el corazón anti-flotantes), identificadores UUID
  tipados (`StoreId`, `RegisterId`, … — el compilador impide mezclarlos).
- **Agregados**: `Sale` (líneas, descuentos, impuestos bps, pagos, cambio),
  `CashSession` (cortes X/Z, movimientos de efectivo, diferencia de cierre),
  `CreditAccount` (límite, cargos, pagos, suspensión),
  `Product`/`ProductVariant`/`PriceList`/`StockLevel` (catálogo estilo Eleventa),
  `Business`/`Store`/`Location`/`Register`/`Currency` (organización multitienda).
- **Eventos de dominio**: `sale.completed`, `sale.refunded`, `cash.sessionOpened`,
  `cash.sessionClosed`, `inventory.adjusted`, `inventory.lowStockDetected`,
  `credit.paymentRegistered`, `user.created`.
- **Errores de dominio**: jerarquía `DomainError` con código HTTP e clave i18n.

`Money` garantiza la regla #3: constructor privado, representación externa
`string` canónica de 4 decimales, aritmética delegada a decimal.js con
`ROUND_HALF_UP`, y `allocateProportionally` para repartos sin perder centavos.

### 2.2 `packages/core-application` — casos de uso y puertos

- **Puertos** (`ports.ts`): `UserRepository`, `OrganizationRepository`,
  `CatalogRepository`, `SalesRepository`, `CreditRepository`, `EventBus`,
  `PasswordHasher`, `SessionTokenService`, `SetupTokenStore`, `ReportsQueryPort`,
  `Clock`, `IdGenerator`. Todas las dependencias de los casos de uso son
  interfaces — inyección de dependencias estructural.
- **Casos de uso** (26 clases): setup/auth (`CompleteSetup`, `Login`),
  organización (`CreateStore`, `CreateLocation`, `CreateRegister`,
  `CreateCurrency`, listados), catálogo (`CreateProduct`, `CreatePriceList`,
  `SetPrice`, `AdjustStock`, `GetStock`), ventas (`CreateSale`,
  `OpenCashSession`, `GetXReport`, `CloseCashSession`, `RecordCashMovement`,
  `RefundSale`), crédito (`CreateCreditAccount`, `RegisterCreditPayment`,
  `GetCreditAccount`) y reportes (`GetSalesSummary`, `GetLowStockAlerts`).
- **DTOs Zod** (`dtos.ts`): validación en la frontera; `StrongPasswordSchema`
  cumple NIST SP 800-63B (12+ caracteres, 4 clases).
- **Adaptadores in-memory**: repositorios completos para pruebas y desarrollo
  sin PostgreSQL (los 17 tests de aplicación corren sobre ellos).

### 2.3 `packages/infrastructure-db` — PostgreSQL puro

- `schema.ts`: interfaz `CigDatabase` de Kysely con TODAS las columnas
  monetarias como `Numeric = string` (espejo de `NUMERIC(19,4)`).
- `migrations.ts`: runner idempotente con tabla de control `schema_migrations`.
- Repositorios `Pg*` que implementan los puertos hidratando agregados de dominio.
- `setup-token-store.ts`: `PgSetupTokenStore` valida expiración de 15 minutos.

### 2.4 `apps/api` — adaptador de entrada

Fastify 5 escuchando `0.0.0.0:8888`. Registro de plugins: `@fastify/helmet`
(cabeceras de seguridad), `@fastify/rate-limit` (300 req/min por IP por defecto).
Autenticación Bearer JWT HS256 verificada con `timingSafeEqual`.
Manejo de errores: `DomainError` → HTTP estándar con clave i18n; cualquier otro
error → log interno completo y respuesta genérica 500 **sin stack trace**.

## 3. Flujo de una venta (trazabilidad completa)

```
POST /sales
  → app.ts (auth JWT, rate limit)
    → CreateSaleUseCase
        1. findOpenSessionByRegister  (caja abierta obligatoria)
        2. findRegisterById → ubicación de la caja (piso de venta)
        3. por línea: findStock → aplicarDelta(-qty) → saveStock
        4. construir agregado Sale (Money string + decimal.js)
        5. pagos CREDIT → CreditAccount.addCharge (límite validado)
        6. sale.confirm() (cobertura de pagos, cambio)
        7. session.recordCashSale(netCash)
        8. sales.save + catalog.saveStock (persistencia)
        9. EventBus.publish(sale.completed) → PgEventStoreBus (auditoría)
  ← 201 { saleId, total, changeDue, status }
```

Si cualquier paso falla, la excepción de dominio viaja al handler global y se
convierte en un HTTP 4xx con mensaje i18n — nunca un `catch` vacío.

## 4. Arquitectura basada en eventos

Cada operación de negocio relevante publica un evento tipado. El bus en
producción (`PgEventStoreBus`) persiste el evento en la tabla `domain_events`
(JSONB) para auditoría. Los handlers se registran con `bus.on(event, handler)`
y sus errores se **propagan** (regla #4: sin ocultamiento). Este diseño permite
añadir proyecciones de lectura, integraciones (impresoras fiscales, BI) o
microservicios downstream sin tocar los casos de uso.

## 5. i18n

`shared-i18n` carga dos diccionarios (`es`, `en`) con contrato estricto:
`assertDictionariesInSync` en la importación garantiza que ambos tengan
exactamente las mismas claves; una clave huérfana rompe el build. La API elige
idioma con `Accept-Language` (fallback ES).

## 6. Decisiones registradas

Las decisiones con alternativas consideradas están documentadas como ADRs en
[docs/ADR/](ADR/): decimal.js (ADR-001), Kysely (ADR-002), NUMERIC(19,4)
(ADR-003), JWT HS256 propio (ADR-004), migraciones SQL (ADR-005) y la suite de
pruebas (ADR-006), más ADR-007 sobre el flujo de setup.
