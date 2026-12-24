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

import type { Dictionary, LocaleDictionaries } from './types.js';
import { assertDictionariesInSync } from './types.js';

/** Diccionario español (idioma base del sistema). */
export const es: Dictionary = {
  'app.name': 'CIG POS',
  'app.tagline': 'Punto de venta multitienda, multicaja, multiubicación y multimoneda',

  'errors.validation': 'Error de validación',
  'errors.notFound': 'Recurso no encontrado',
  'errors.unauthorized': 'No autorizado',
  'errors.forbidden': 'Acceso denegado',
  'errors.conflict': 'Conflicto con el estado actual',
  'errors.rateLimited': 'Demasiadas solicitudes',
  'errors.internal': 'Error interno del servidor',
  'errors.setupTokenInvalid': 'Token de configuración inválido o expirado',
  'errors.setupAlreadyCompleted': 'La configuración inicial ya fue completada',

  'auth.login.success': 'Sesión iniciada',
  'auth.login.invalidCredentials': 'Credenciales inválidas',
  'auth.logout.success': 'Sesión terminada',
  'auth.setup.adminCreated': 'Usuario administrador creado',
  'auth.password.tooWeak': 'La contraseña no cumple la política de seguridad',
  'auth.session.expired': 'La sesión ha expirado',

  'sales.created': 'Venta registrada',
  'sales.refunded': 'Devolución aplicada',
  'sales.insufficientStock': 'Stock insuficiente para el producto {sku}',
  'sales.registerClosed': 'La caja está cerrada',
  'sales.invalidTender': 'Medio de pago inválido',
  'sales.creditLimitExceeded': 'Límite de crédito excedido para el cliente',

  'cash.sessionOpened': 'Caja abierta',
  'cash.sessionClosed': 'Caja cerrada',
  'cash.xReport': 'Corte X (parcial)',
  'cash.zReport': 'Corte Z (cierre)',
  'cash.sessionAlreadyOpen': 'Ya existe una sesión abierta para esta caja',
  'cash.noOpenSession': 'No hay una sesión abierta para esta caja',
  'cash.expectedCashMismatch': 'El efectivo contado no coincide con el esperado',

  'inventory.adjusted': 'Inventario ajustado',
  'inventory.lowStock': 'Stock bajo para {sku}',
  'inventory.productNotFound': 'Producto no encontrado',

  'catalog.priceListCreated': 'Lista de precios creada',
  'catalog.variantAdded': 'Variante agregada',

  'credit.accountCreated': 'Cuenta de crédito creada',
  'credit.paymentRegistered': 'Pago registrado',
  'credit.paymentExceedsBalance': 'El pago excede el saldo pendiente',

  'reports.generated': 'Reporte generado',

  'setup.businessCreated': 'Negocio creado',
  'setup.storeCreated': 'Tienda creada',
  'setup.locationCreated': 'Ubicación creada',
  'setup.registerCreated': 'Caja creada',
  'setup.currencyCreated': 'Moneda creada',
};

/** Diccionario inglés. */
export const en: Dictionary = {
  'app.name': 'CIG POS',
  'app.tagline': 'Multi-store, multi-register, multi-location, multi-currency point of sale',

  'errors.validation': 'Validation error',
  'errors.notFound': 'Resource not found',
  'errors.unauthorized': 'Unauthorized',
  'errors.forbidden': 'Access denied',
  'errors.conflict': 'Conflict with current state',
  'errors.rateLimited': 'Too many requests',
  'errors.internal': 'Internal server error',
  'errors.setupTokenInvalid': 'Invalid or expired setup token',
  'errors.setupAlreadyCompleted': 'Initial setup already completed',

  'auth.login.success': 'Session started',
  'auth.login.invalidCredentials': 'Invalid credentials',
  'auth.logout.success': 'Session ended',
  'auth.setup.adminCreated': 'Administrator user created',
  'auth.password.tooWeak': 'Password does not meet the security policy',
  'auth.session.expired': 'Session has expired',

  'sales.created': 'Sale recorded',
  'sales.refunded': 'Refund applied',
  'sales.insufficientStock': 'Insufficient stock for product {sku}',
  'sales.registerClosed': 'Register is closed',
  'sales.invalidTender': 'Invalid tender',
  'sales.creditLimitExceeded': 'Credit limit exceeded for the customer',

  'cash.sessionOpened': 'Register session opened',
  'cash.sessionClosed': 'Register session closed',
  'cash.xReport': 'X report (partial)',
  'cash.zReport': 'Z report (closing)',
  'cash.sessionAlreadyOpen': 'There is already an open session for this register',
  'cash.noOpenSession': 'There is no open session for this register',
  'cash.expectedCashMismatch': 'Counted cash does not match the expected amount',

  'inventory.adjusted': 'Inventory adjusted',
  'inventory.lowStock': 'Low stock for {sku}',
  'inventory.productNotFound': 'Product not found',

  'catalog.priceListCreated': 'Price list created',
  'catalog.variantAdded': 'Variant added',

  'credit.accountCreated': 'Credit account created',
  'credit.paymentRegistered': 'Payment registered',
  'credit.paymentExceedsBalance': 'Payment exceeds outstanding balance',

  'reports.generated': 'Report generated',

  'setup.businessCreated': 'Business created',
  'setup.storeCreated': 'Store created',
  'setup.locationCreated': 'Location created',
  'setup.registerCreated': 'Register created',
  'setup.currencyCreated': 'Currency created',
};

/** Verificación en tiempo de carga: ambos diccionarios deben tener las mismas claves. */
assertDictionariesInSync(es, en, 'en');

/** Mapa inmutable de diccionarios por idioma. */
export const dictionaries: LocaleDictionaries = { es, en };
