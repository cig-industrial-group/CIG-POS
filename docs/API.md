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

# Referencia de la API REST — CIG POS

Base: `http://<host>:8888` · Formato JSON · Autenticación `Authorization: Bearer <jwt>`.

## Convenciones

- Éxito: `{ "ok": true, "data": … }`
- Error: `{ "ok": false, "error": { "code": "…", "message": "…" } }`
- Códigos: 200/201 éxito · 400 validación · 401 sin sesión/token inválido ·
  403 rol insuficiente · 404 no existe · 409 regla de negocio · 429 rate limit ·
  500 interno (sin detalles).
- Idioma: cabecera `Accept-Language: es|en` (fallback ES).
- Montos: **strings decimales** de hasta 4 decimales (`"125.5000"`), jamás numbers.

## Rutas públicas

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/health` | Estado del servicio (`{status:"healthy",version}`) |
| GET | `/setup/status` | `{setupCompleted: boolean}` |
| POST | `/setup` | Crear primer ADMIN (ver abajo) |
| POST | `/auth/login` | Login → JWT |

### POST /setup
```json
{
  "setupToken": "64-hex-del-instalador",
  "businessName": "Comercial CIG SA de CV",
  "adminEmail": "admin@empresa.mx",
  "adminFullName": "Nombre Apellido",
  "adminPassword": "Minimo12#caracteres"
}
```
→ `201 {businessId, adminUserId, adminEmail}` · Errores: 401 token inválido/expirado, 409 ya completado.

### POST /auth/login
`{email, password}` → `{token, user:{email, role, businessId}}` · 401 credenciales inválidas.

## Organización (ADMIN/MANAGER para crear)

| Método | Ruta | Body / params |
| --- | --- | --- |
| POST | `/org/stores` | `{businessId, name, address?, phone?}` → 201 |
| GET | `/org/stores/:businessId` | Lista de tiendas |
| POST | `/org/locations` | `{storeId, name, kind: SALES_FLOOR\|WAREHOUSE\|STORAGE_ROOM}` |
| GET | `/org/locations/:storeId` | Lista |
| POST | `/org/registers` | `{storeId, locationId, name}` |
| GET | `/org/registers/:storeId` | Lista |
| POST | `/org/currencies` | `{businessId, code:"MXN", name, symbol, exchangeRateToBase:"1.0000", isBase}` (ADMIN) |

## Catálogo e inventario (ADMIN/MANAGER)

| Método | Ruta | Descripción |
| --- | --- | --- |
| POST | `/catalog/products` | Producto + variantes: `{businessId, name, category?, taxable, variants:[{sku, attributes, reorderPoint}]}` |
| POST | `/catalog/price-lists` | `{businessId, name, currency, isDefault}` |
| POST | `/catalog/prices` | `{priceListId, variantId, price:"199.9900"}` |
| POST | `/inventory/adjustments` | `{variantId, locationId, delta, reason}` → publica eventos `inventory.adjusted` y `inventory.lowStockDetected` |
| GET | `/inventory/stock/:locationId` | Stock por ubicación con bandera `low` |

## Caja (sesión con cortes X/Z)

| Método | Ruta | Descripción |
| --- | --- | --- |
| POST | `/cash/sessions/open` | `{registerId, openedBy, openingFloat:"500.0000"}` → 201 (409 si ya hay sesión abierta) |
| GET | `/cash/x-report/:registerId` | **Corte X** (parcial): expectedCash, totalSales, totalRefunds |
| POST | `/cash/sessions/close` | **Corte Z**: `{cashSessionId, countedCash, closedBy}` → diferencia, zReportNumber (ADMIN/MANAGER) |
| POST | `/cash/movements/in` | `{cashSessionId, amount, reason}` entrada de efectivo |
| POST | `/cash/movements/out` | salida de efectivo (ADMIN/MANAGER) |

## Ventas

### POST /sales
```json
{
  "storeId": "uuid", "registerId": "uuid", "cashierId": "uuid", "currency": "MXN",
  "creditAccountId": null,
  "lines": [{ "variantId": "uuid", "quantity": 3, "unitPrice": "100.0000",
              "discount": "50.0000", "taxRateBps": 1600 }],
  "payments": [{ "tenderType": "CASH", "amount": "350.0000", "reference": null }]
}
```
→ `201 {saleId, total:"290.0000", changeDue:"60.0000", status:"COMPLETED"}`
Errores: 409 sin sesión abierta / stock insuficiente / límite de crédito excedido.

### POST /sales/refund (ADMIN/MANAGER)
`{saleId, reason}` → repone stock, registra devolución de efectivo, evento `sale.refunded`.

## Crédito (cuentas por cobrar)

| Método | Ruta | Descripción |
| --- | --- | --- |
| POST | `/credit/accounts` | `{businessId, storeId, customerName, customerEmail?, creditLimit:"5000.0000", currency}` (ADMIN/MANAGER) |
| GET | `/credit/accounts/:id` | Saldo, crédito disponible, estado |
| POST | `/credit/payments` | `{creditAccountId, amount, receivedBy, note?}` (409 si excede saldo) |

## Reportes gerenciales (ADMIN/MANAGER/AUDITOR)

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/reports/sales-summary?storeId&from&to` | Totales, devoluciones, neto, ticket promedio |
| GET | `/reports/low-stock/:businessId` | Variantes en/punto de reorden |

## Rate limiting

300 solicitudes/minuto por IP (ajustable con `CIG_RATE_LIMIT_MAX` /
`CIG_RATE_LIMIT_WINDOW_MS`). Excedido → `429 {code:"RATE_LIMITED"}`.
