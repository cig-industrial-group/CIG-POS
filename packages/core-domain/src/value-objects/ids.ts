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
 * Value Objects de identificación fuertemente tipados.
 * Cada ID es una clase distinta: el compilador impide mezclar StoreId con RegisterId.
 */

export class InvalidIdError extends Error {
  public constructor(value: string, kind: string) {
    super(`Invalid ${kind}: "${value}"`);
    this.name = 'InvalidIdError';
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: string, kind: string): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new InvalidIdError(value, kind);
  }
  return value;
}

/** Contrato común (estructural) de todos los IDs UUID. */
export interface UuidIdentifier {
  readonly value: string;
  equals(other: { readonly value: string }): boolean;
}

/** Clase base: valida formato UUID en el constructor de toda subclase. */
abstract class BaseUuidId {
  public readonly value: string;

  protected constructor(value: string, kind: string) {
    this.value = assertUuid(value, kind);
  }

  public equals(other: { readonly value: string }): boolean {
    return this.value === other.value;
  }

  public toString(): string {
    return this.value;
  }
}

/** IDs de negocio. Cada clase valida su UUID en la construcción. */
export class BusinessId extends BaseUuidId { public constructor(value: string) { super(value, 'BusinessId'); } public static of(value: string): BusinessId { return new BusinessId(value); } }
export class StoreId extends BaseUuidId { public constructor(value: string) { super(value, 'StoreId'); } public static of(value: string): StoreId { return new StoreId(value); } }
export class LocationId extends BaseUuidId { public constructor(value: string) { super(value, 'LocationId'); } public static of(value: string): LocationId { return new LocationId(value); } }
export class RegisterId extends BaseUuidId { public constructor(value: string) { super(value, 'RegisterId'); } public static of(value: string): RegisterId { return new RegisterId(value); } }
export class UserId extends BaseUuidId { public constructor(value: string) { super(value, 'UserId'); } public static of(value: string): UserId { return new UserId(value); } }
export class ProductId extends BaseUuidId { public constructor(value: string) { super(value, 'ProductId'); } public static of(value: string): ProductId { return new ProductId(value); } }
export class ProductVariantId extends BaseUuidId { public constructor(value: string) { super(value, 'ProductVariantId'); } public static of(value: string): ProductVariantId { return new ProductVariantId(value); } }
export class PriceListId extends BaseUuidId { public constructor(value: string) { super(value, 'PriceListId'); } public static of(value: string): PriceListId { return new PriceListId(value); } }
export class SaleId extends BaseUuidId { public constructor(value: string) { super(value, 'SaleId'); } public static of(value: string): SaleId { return new SaleId(value); } }
export class SaleLineId extends BaseUuidId { public constructor(value: string) { super(value, 'SaleLineId'); } public static of(value: string): SaleLineId { return new SaleLineId(value); } }
export class CashSessionId extends BaseUuidId { public constructor(value: string) { super(value, 'CashSessionId'); } public static of(value: string): CashSessionId { return new CashSessionId(value); } }
export class CreditAccountId extends BaseUuidId { public constructor(value: string) { super(value, 'CreditAccountId'); } public static of(value: string): CreditAccountId { return new CreditAccountId(value); } }
export class PaymentId extends BaseUuidId { public constructor(value: string) { super(value, 'PaymentId'); } public static of(value: string): PaymentId { return new PaymentId(value); } }
export class InventoryAdjustmentId extends BaseUuidId { public constructor(value: string) { super(value, 'InventoryAdjustmentId'); } public static of(value: string): InventoryAdjustmentId { return new InventoryAdjustmentId(value); } }
