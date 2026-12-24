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
 * Eventos de dominio (arquitectura basada en eventos, requisito de la especificación).
 * Cada evento es inmutable y tipado; el EventBus los publica tras confirmar transacciones.
 */

export interface DomainEvent {
  readonly eventName: string;
  readonly occurredAt: string;
  readonly aggregateId: string;
}

export interface SaleCompletedEvent extends DomainEvent {
  readonly eventName: 'sale.completed';
  readonly saleId: string;
  readonly storeId: string;
  readonly registerId: string;
  readonly businessId: string;
  readonly total: string;
  readonly currency: string;
  readonly lines: readonly {
    readonly variantId: string;
    readonly quantity: number;
    readonly unitPrice: string;
    readonly lineTotal: string;
  }[];
}

export interface SaleRefundedEvent extends DomainEvent {
  readonly eventName: 'sale.refunded';
  readonly saleId: string;
  readonly storeId: string;
  readonly totalRefunded: string;
  readonly currency: string;
}

export interface CashSessionOpenedEvent extends DomainEvent {
  readonly eventName: 'cash.sessionOpened';
  readonly cashSessionId: string;
  readonly registerId: string;
  readonly openingFloat: string;
  readonly currency: string;
}

export interface CashSessionClosedEvent extends DomainEvent {
  readonly eventName: 'cash.sessionClosed';
  readonly cashSessionId: string;
  readonly registerId: string;
  readonly zReportNumber: number;
  readonly countedCash: string;
  readonly expectedCash: string;
  readonly difference: string;
  readonly currency: string;
}

export interface InventoryAdjustedEvent extends DomainEvent {
  readonly eventName: 'inventory.adjusted';
  readonly variantId: string;
  readonly locationId: string;
  readonly delta: number;
  readonly reason: string;
}

export interface CreditPaymentRegisteredEvent extends DomainEvent {
  readonly eventName: 'credit.paymentRegistered';
  readonly creditAccountId: string;
  readonly paymentId: string;
  readonly amount: string;
  readonly currency: string;
}

export interface LowStockDetectedEvent extends DomainEvent {
  readonly eventName: 'inventory.lowStockDetected';
  readonly variantId: string;
  readonly locationId: string;
  readonly currentStock: number;
  readonly reorderPoint: number;
}

export interface UserCreatedEvent extends DomainEvent {
  readonly eventName: 'user.created';
  readonly userId: string;
  readonly email: string;
  readonly role: string;
}

/** Unión discriminada de todos los eventos del sistema. */
export type CigDomainEvent =
  | SaleCompletedEvent
  | SaleRefundedEvent
  | CashSessionOpenedEvent
  | CashSessionClosedEvent
  | InventoryAdjustedEvent
  | CreditPaymentRegisteredEvent
  | LowStockDetectedEvent
  | UserCreatedEvent;
