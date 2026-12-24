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

export { Money, zeroMoney, MONEY_SCALE, MONEY_PRECISION, InvalidMoneyError, CurrencyMismatchError } from './value-objects/money.js';
export type { CurrencyCode } from './value-objects/money.js';
export {
  BusinessId, StoreId, LocationId, RegisterId, UserId, ProductId, ProductVariantId,
  PriceListId, SaleId, SaleLineId, CashSessionId, CreditAccountId, PaymentId, InventoryAdjustmentId, InvalidIdError,
} from './value-objects/ids.js';
export { DomainError, ValidationError, NotFoundError, UnauthorizedError, ForbiddenError, ConflictError, RateLimitError, InvalidInputError, BusinessRuleError } from './errors.js';
export type { Result } from './errors.js';
export { ok, err } from './errors.js';
export type {
  DomainEvent, SaleCompletedEvent, SaleRefundedEvent, CashSessionOpenedEvent,
  CashSessionClosedEvent, InventoryAdjustedEvent, CreditPaymentRegisteredEvent,
  LowStockDetectedEvent, UserCreatedEvent, CigDomainEvent,
} from './events.js';
export { Sale, SaleLine, SalePayment, TENDER_TYPES, SALE_STATUSES } from './aggregates/sale.js';
export type { TenderType, SaleStatus } from './aggregates/sale.js';
export { CashSession, CashMovement, CASH_SESSION_STATUSES, CASH_MOVEMENT_TYPES } from './aggregates/cash-session.js';
export type { CashSessionStatus, CashMovementType } from './aggregates/cash-session.js';
export { CreditAccount, CreditPayment, CreditCharge, CREDIT_ACCOUNT_STATUSES } from './aggregates/credit-account.js';
export type { CreditAccountStatus } from './aggregates/credit-account.js';
export { Product, ProductVariant, PriceList, StockLevel } from './aggregates/catalog.js';
export { Business, Store, Location, Register, Currency, User, USER_ROLES, convertMoney, validateOpeningFloat } from './aggregates/organization.js';
export type { UserRole } from './aggregates/organization.js';
