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
 * Entidades de catálogo: Product con variantes (SKU) y listas de precios
 * múltiples — capacidades de referencia de Eleventa POS.
 */

import { BusinessRuleError, InvalidInputError } from '../errors.js';
import { BusinessId, PriceListId, ProductId, ProductVariantId } from '../value-objects/ids.js';
import { Money } from '../value-objects/money.js';

/** SKU válido: 3-40 caracteres alfanuméricos, guiones y guiones bajos. */
const SKU_PATTERN = /^[A-Za-z0-9_-]{3,40}$/;

/** Variante de producto (SKU único). */
export class ProductVariant {
  public constructor(
    public readonly variantId: ProductVariantId,
    public readonly sku: string,
    public readonly attributes: Readonly<Record<string, string>>,
    public readonly reorderPoint: number,
  ) {
    if (!SKU_PATTERN.test(sku)) {
      throw new InvalidInputError(`Invalid SKU "${sku}": 3-40 alphanumeric/hyphen/underscore characters required`);
    }
    if (!Number.isInteger(reorderPoint) || reorderPoint < 0) {
      throw new InvalidInputError(`reorderPoint must be a non-negative integer, got ${reorderPoint}`);
    }
  }
}

/** Agregado raíz Producto (con variantes). */
export class Product {
  public readonly variants: ProductVariant[] = [];

  public constructor(
    public readonly productId: ProductId,
    public readonly businessId: BusinessId,
    public readonly name: string,
    public readonly category: string | null,
    public readonly taxable: boolean,
    public readonly createdAt: string,
  ) {
    if (name.trim() === '') {
      throw new InvalidInputError('Product name cannot be empty');
    }
  }

  /** Agrega una variante validando SKU único dentro del producto. */
  public addVariant(variant: ProductVariant): void {
    const duplicate = this.variants.some((v: ProductVariant): boolean => v.sku === variant.sku);
    if (duplicate) {
      throw new BusinessRuleError(`Duplicate SKU "${variant.sku}" in product ${this.productId.value}`);
    }
    this.variants.push(variant);
  }

  /** Busca variante por SKU. */
  public variantBySku(sku: string): ProductVariant | undefined {
    return this.variants.find((v: ProductVariant): boolean => v.sku === sku);
  }
}

/** Lista de precios con precios por variante para una moneda. */
export class PriceList {
  private readonly prices: Map<string, Money> = new Map<string, Money>();

  public constructor(
    public readonly priceListId: PriceListId,
    public readonly businessId: BusinessId,
    public readonly name: string,
    public readonly currency: string,
    public readonly isDefault: boolean,
    public readonly createdAt: string,
  ) {
    if (name.trim() === '') {
      throw new InvalidInputError('Price list name cannot be empty');
    }
  }

  /** Define el precio de una variante (clave compuesta variantId). */
  public setPrice(variantId: ProductVariantId, price: Money): void {
    if (price.currency !== this.currency) {
      throw new BusinessRuleError(`Price currency ${price.currency} does not match list currency ${this.currency}`);
    }
    if (price.isNegative()) {
      throw new BusinessRuleError('Price cannot be negative');
    }
    this.prices.set(variantId.value, price);
  }

  /** Obtiene el precio de una variante; undefined si no está definido. */
  public priceOf(variantId: ProductVariantId): Money | undefined {
    return this.prices.get(variantId.value);
  }

  /** Número de precios definidos. */
  public size(): number {
    return this.prices.size;
  }
}

/** Nivel de stock por (variante, ubicación). */
export class StockLevel {
  public constructor(
    public readonly variantId: ProductVariantId,
    public readonly locationId: string,
    public quantity: number,
    public readonly reorderPoint: number,
  ) {
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new InvalidInputError(`Stock quantity must be a non-negative integer, got ${quantity}`);
    }
  }

  /** Aplica un delta validando que no quede negativo. */
  public applyDelta(delta: number): void {
    const next = this.quantity + delta;
    if (next < 0) {
      throw new BusinessRuleError(`Insufficient stock for ${this.variantId.value}: available ${this.quantity}, requested ${-delta}`);
    }
    this.quantity = next;
  }

  public isLow(): boolean {
    return this.quantity <= this.reorderPoint;
  }
}
