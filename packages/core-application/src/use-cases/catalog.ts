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
 * Casos de uso de CATÁLOGO e INVENTARIO: productos con variantes (SKU),
 * listas de precios múltiples y ajustes de stock en tiempo real con eventos.
 */

import {
  BusinessId, Product, ProductId, ProductVariant, ProductVariantId, PriceList, PriceListId,
  StockLevel, InvalidInputError, NotFoundError, BusinessRuleError,
  Money, type InventoryAdjustedEvent, type LowStockDetectedEvent,
} from '@cig-pos/core-domain';
import {
  CreateProductSchema, CreatePriceListSchema, SetPriceSchema, AdjustStockSchema,
  type CreateProductInput, type CreatePriceListInput, type SetPriceInput, type AdjustStockInput,
} from '../dtos.js';
import type { CatalogRepository, Clock, EventBus, IdGenerator } from '../ports.js';

function parseOrThrow<T>(schema: { safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: { path: (string | number)[]; message: string }[] } } }, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new InvalidInputError(`Validation failed: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return result.data;
}

/** Crear producto con al menos una variante (SKU). */
export class CreateProductUseCase {
  public constructor(
    private readonly catalog: CatalogRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  public async execute(raw: CreateProductInput): Promise<{ productId: string; skus: readonly string[] }> {
    const input = parseOrThrow(CreateProductSchema, raw);
    // SKU globalmente único dentro del negocio:
    for (const v of input.variants) {
      const existing = await this.catalog.findVariantBySku(input.businessId, v.sku);
      if (existing !== null) {
        throw new BusinessRuleError(`SKU ${v.sku} already exists in this business`);
      }
    }
    const product = new Product(
      ProductId.of(this.ids.uuid()),
      BusinessId.of(input.businessId),
      input.name,
      input.category ?? null,
      input.taxable,
      this.clock.isoNow(),
    );
    for (const v of input.variants) {
      product.addVariant(new ProductVariant(
        ProductVariantId.of(this.ids.uuid()),
        v.sku,
        v.attributes,
        v.reorderPoint,
      ));
    }
    await this.catalog.saveProduct(product);
    return { productId: product.productId.value, skus: product.variants.map((v: ProductVariant): string => v.sku) };
  }
}

/** Crear lista de precios (múltiples listas por negocio, estilo Eleventa). */
export class CreatePriceListUseCase {
  public constructor(
    private readonly catalog: CatalogRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  public async execute(raw: CreatePriceListInput): Promise<{ priceListId: string; name: string }> {
    const input = parseOrThrow(CreatePriceListSchema, raw);
    const list = new PriceList(
      PriceListId.of(this.ids.uuid()),
      BusinessId.of(input.businessId),
      input.name,
      input.currency,
      input.isDefault,
      this.clock.isoNow(),
    );
    await this.catalog.savePriceList(list);
    return { priceListId: list.priceListId.value, name: list.name };
  }
}

/** Asignar precio de una variante en una lista. */
export class SetPriceUseCase {
  public constructor(private readonly catalog: CatalogRepository) {}

  public async execute(raw: SetPriceInput): Promise<{ variantId: string; price: string }> {
    const input = parseOrThrow(SetPriceSchema, raw);
    const list = await this.catalog.findPriceListById(input.priceListId);
    if (list === null) {
      throw new NotFoundError(`Price list ${input.priceListId} not found`);
    }
    const variantId = ProductVariantId.of(input.variantId);
    list.setPrice(variantId, Money.fromString(input.price, list.currency));
    await this.catalog.savePriceList(list);
    return { variantId: variantId.value, price: input.price };
  }
}

/**
 * Ajustar stock (entrada, salida, corrección). Publica eventos
 * inventory.adjusted e inventory.lowStockDetected (arquitectura de eventos).
 */
export class AdjustStockUseCase {
  public constructor(
    private readonly catalog: CatalogRepository,
    private readonly clock: Clock,
    _ids: IdGenerator,
    private readonly events: EventBus,
  ) {}

  public async execute(raw: AdjustStockInput): Promise<{ variantId: string; locationId: string; newQuantity: number }> {
    const input = parseOrThrow(AdjustStockSchema, raw);
    const variantId = ProductVariantId.of(input.variantId);
    const existing = await this.catalog.findStock(variantId.value, input.locationId);
    // Stock nuevo: hereda el reorderPoint de la variante (buscada en catálogo).
    let reorderPoint = 0;
    if (existing === null) {
      const product = await this.catalog.findProductByVariantId(variantId.value);
      const variant = product?.variants.find((v: ProductVariant): boolean => v.variantId.value === variantId.value);
      reorderPoint = variant?.reorderPoint ?? 0;
    }
    const level = existing ?? new StockLevel(variantId, input.locationId, 0, reorderPoint);
    level.applyDelta(input.delta);
    await this.catalog.saveStock(level);

    const adjusted: InventoryAdjustedEvent = {
      eventName: 'inventory.adjusted',
      occurredAt: this.clock.isoNow(),
      aggregateId: `${variantId.value}:${input.locationId}`,
      variantId: variantId.value,
      locationId: input.locationId,
      delta: input.delta,
      reason: input.reason,
    };
    await this.events.publish(adjusted);

    if (level.isLow() && input.delta < 0) {
      const lowStock: LowStockDetectedEvent = {
        eventName: 'inventory.lowStockDetected',
        occurredAt: this.clock.isoNow(),
        aggregateId: `${variantId.value}:${input.locationId}`,
        variantId: variantId.value,
        locationId: input.locationId,
        currentStock: level.quantity,
        reorderPoint: level.reorderPoint,
      };
      await this.events.publish(lowStock);
    }

    return { variantId: variantId.value, locationId: input.locationId, newQuantity: level.quantity };
  }
}

/** Consultar stock por ubicación (inventario en tiempo real). */
export class GetStockUseCase {
  public constructor(private readonly catalog: CatalogRepository) {}

  public async execute(locationId: string): Promise<readonly { variantId: string; quantity: number; reorderPoint: number; low: boolean }[]> {
    const levels = await this.catalog.listStockByLocation(locationId);
    return levels.map((l: StockLevel): { variantId: string; quantity: number; reorderPoint: number; low: boolean } => ({
      variantId: l.variantId.value,
      quantity: l.quantity,
      reorderPoint: l.reorderPoint,
      low: l.isLow(),
    }));
  }
}
