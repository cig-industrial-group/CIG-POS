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
 * Casos de uso de ORGANIZACIÓN: Tiendas, Ubicaciones, Cajas y Monedas.
 * La especificación exige que TODO esto se cree DESDE DENTRO del sistema
 * por un ADMIN autenticado (nunca por el instalador).
 */

import {
  Store, StoreId, Location, LocationId, Register, RegisterId,
  Currency as CurrencyEntity, BusinessRuleError, InvalidInputError, NotFoundError,
} from '@cig-pos/core-domain';
import {
  CreateStoreSchema, CreateLocationSchema, CreateRegisterSchema, CreateCurrencySchema,
  type CreateStoreInput, type CreateLocationInput, type CreateRegisterInput, type CreateCurrencyInput,
} from '../dtos.js';
import type { Clock, IdGenerator, OrganizationRepository } from '../ports.js';

function parseOrThrow<T>(schema: { safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: { path: (string | number)[]; message: string }[] } } }, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new InvalidInputError(`Validation failed: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return result.data;
}

/** Crear tienda (multitienda). */
export class CreateStoreUseCase {
  public constructor(
    private readonly org: OrganizationRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  public async execute(raw: CreateStoreInput): Promise<{ storeId: string; name: string }> {
    const input = parseOrThrow(CreateStoreSchema, raw);
    const business = await this.org.findBusinessById(input.businessId);
    if (business === null) {
      throw new NotFoundError(`Business ${input.businessId} not found`);
    }
    const store = new Store(
      StoreId.of(this.ids.uuid()),
      business.businessId,
      input.name,
      input.address ?? null,
      input.phone ?? null,
      true,
      this.clock.isoNow(),
    );
    await this.org.saveStore(store);
    return { storeId: store.storeId.value, name: store.name };
  }
}

/** Crear ubicación (multiubicación: piso, almacén, bodega). */
export class CreateLocationUseCase {
  public constructor(
    private readonly org: OrganizationRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  public async execute(raw: CreateLocationInput): Promise<{ locationId: string; name: string }> {
    const input = parseOrThrow(CreateLocationSchema, raw);
    const store = await this.org.findStoreById(input.storeId);
    if (store === null) {
      throw new NotFoundError(`Store ${input.storeId} not found`);
    }
    const location = new Location(
      LocationId.of(this.ids.uuid()),
      store.storeId,
      input.name,
      input.kind,
      true,
      this.clock.isoNow(),
    );
    await this.org.saveLocation(location);
    return { locationId: location.locationId.value, name: location.name };
  }
}

/** Crear caja (multicaja). */
export class CreateRegisterUseCase {
  public constructor(
    private readonly org: OrganizationRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  public async execute(raw: CreateRegisterInput): Promise<{ registerId: string; name: string }> {
    const input = parseOrThrow(CreateRegisterSchema, raw);
    const store = await this.org.findStoreById(input.storeId);
    if (store === null) {
      throw new NotFoundError(`Store ${input.storeId} not found`);
    }
    const location = await this.org.findLocationById(input.locationId);
    if (location === null) {
      throw new NotFoundError(`Location ${input.locationId} not found`);
    }
    if (!location.storeId.equals(store.storeId)) {
      throw new BusinessRuleError('Location does not belong to the given store');
    }
    const register = new Register(
      RegisterId.of(this.ids.uuid()),
      store.storeId,
      location.locationId,
      input.name,
      true,
      this.clock.isoNow(),
    );
    await this.org.saveRegister(register);
    return { registerId: register.registerId.value, name: register.name };
  }
}

/** Crear moneda (multimoneda) con tasa de cambio respecto a la base. */
export class CreateCurrencyUseCase {
  public constructor(
    private readonly org: OrganizationRepository,
    _clock: Clock,
  ) {}

  public async execute(raw: CreateCurrencyInput): Promise<{ code: string; isBase: boolean }> {
    const input = parseOrThrow(CreateCurrencySchema, raw);
    const business = await this.org.findBusinessById(input.businessId);
    if (business === null) {
      throw new NotFoundError(`Business ${input.businessId} not found`);
    }
    const existing = await this.org.findCurrency(input.businessId, input.code);
    if (existing !== null) {
      throw new BusinessRuleError(`Currency ${input.code} already exists for this business`);
    }
    if (input.isBase) {
      // Solo puede haber una moneda base por negocio.
      const currencies = await this.org.listCurrencies(input.businessId);
      const hasBase = currencies.some((c: CurrencyEntity): boolean => c.isBase);
      if (hasBase) {
        throw new BusinessRuleError('Business already has a base currency');
      }
    }
    const currency = new CurrencyEntity(
      business.businessId,
      input.code,
      input.name,
      input.symbol,
      input.exchangeRateToBase,
      input.isBase,
    );
    await this.org.saveCurrency(currency);
    return { code: currency.code, isBase: currency.isBase };
  }
}

/** Listar tiendas de un negocio. */
export class ListStoresUseCase {
  public constructor(private readonly org: OrganizationRepository) {}

  public async execute(businessId: string): Promise<readonly { storeId: string; name: string; active: boolean }[]> {
    const stores = await this.org.listStoresByBusiness(businessId);
    return stores.map((s: Store): { storeId: string; name: string; active: boolean } => ({
      storeId: s.storeId.value,
      name: s.name,
      active: s.active,
    }));
  }
}

/** Listar ubicaciones de una tienda. */
export class ListLocationsUseCase {
  public constructor(private readonly org: OrganizationRepository) {}

  public async execute(storeId: string): Promise<readonly { locationId: string; name: string; kind: string }[]> {
    const locations = await this.org.listLocationsByStore(storeId);
    return locations.map((l: Location): { locationId: string; name: string; kind: string } => ({
      locationId: l.locationId.value,
      name: l.name,
      kind: l.kind,
    }));
  }
}

/** Listar cajas de una tienda. */
export class ListRegistersUseCase {
  public constructor(private readonly org: OrganizationRepository) {}

  public async execute(storeId: string): Promise<readonly { registerId: string; name: string; active: boolean }[]> {
    const registers = await this.org.listRegistersByStore(storeId);
    return registers.map((r: Register): { registerId: string; name: string; active: boolean } => ({
      registerId: r.registerId.value,
      name: r.name,
      active: r.active,
    }));
  }
}
