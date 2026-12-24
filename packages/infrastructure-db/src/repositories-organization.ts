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
 * Repositorios PostgreSQL de organización y usuarios (adaptador de puertos).
 */

import type { Kysely } from 'kysely';
import {
  Business, BusinessId, Store, StoreId, Location, LocationId, Register, RegisterId,
  Currency as CurrencyEntity, User, UserId, type UserRole,
} from '@cig-pos/core-domain';
import type { OrganizationRepository, UserRepository } from '@cig-pos/core-application';
import type { CigDatabase } from './schema.js';

type Db = Kysely<CigDatabase>;

export class PgOrganizationRepository implements OrganizationRepository {
  public constructor(private readonly db: Db) {}

  public async saveBusiness(b: Business): Promise<void> {
    await this.db
      .insertInto('businesses')
      .values({ id: b.businessId.value, legal_name: b.legalName, tax_id: b.taxId, created_at: b.createdAt })
      .onConflict((oc) => oc.column('id').doUpdateSet({ legal_name: b.legalName, tax_id: b.taxId }))
      .execute();
  }

  public async findBusinessById(id: string): Promise<Business | null> {
    const row = await this.db.selectFrom('businesses').selectAll().where('id', '=', id).executeTakeFirst();
    if (row === undefined) { return null; }
    return new Business(BusinessId.of(row.id), row.legal_name, row.tax_id, row.created_at);
  }

  public async listBusinesses(): Promise<Business[]> {
    const rows = await this.db.selectFrom('businesses').selectAll().orderBy('created_at', 'asc').execute();
    return rows.map((r) => new Business(BusinessId.of(r.id), r.legal_name, r.tax_id, r.created_at));
  }

  public async saveStore(s: Store): Promise<void> {
    await this.db
      .insertInto('stores')
      .values({
        id: s.storeId.value, business_id: s.businessId.value, name: s.name,
        address: s.address, phone: s.phone, active: s.active, created_at: s.createdAt,
      })
      .onConflict((oc) => oc.column('id').doUpdateSet({ name: s.name, address: s.address, phone: s.phone, active: s.active }))
      .execute();
  }

  public async findStoreById(id: string): Promise<Store | null> {
    const row = await this.db.selectFrom('stores').selectAll().where('id', '=', id).executeTakeFirst();
    if (row === undefined) { return null; }
    return new Store(StoreId.of(row.id), BusinessId.of(row.business_id), row.name, row.address, row.phone, row.active, row.created_at);
  }

  public async listStoresByBusiness(businessId: string): Promise<Store[]> {
    const rows = await this.db.selectFrom('stores').selectAll().where('business_id', '=', businessId).execute();
    return rows.map((r) => new Store(StoreId.of(r.id), BusinessId.of(r.business_id), r.name, r.address, r.phone, r.active, r.created_at));
  }

  public async saveLocation(l: Location): Promise<void> {
    await this.db
      .insertInto('locations')
      .values({
        id: l.locationId.value, store_id: l.storeId.value, name: l.name,
        kind: l.kind, active: l.active, created_at: l.createdAt,
      })
      .onConflict((oc) => oc.column('id').doUpdateSet({ name: l.name, kind: l.kind, active: l.active }))
      .execute();
  }

  public async findLocationById(id: string): Promise<Location | null> {
    const row = await this.db.selectFrom('locations').selectAll().where('id', '=', id).executeTakeFirst();
    if (row === undefined) { return null; }
    return new Location(LocationId.of(row.id), StoreId.of(row.store_id), row.name, row.kind, row.active, row.created_at);
  }

  public async listLocationsByStore(storeId: string): Promise<Location[]> {
    const rows = await this.db.selectFrom('locations').selectAll().where('store_id', '=', storeId).execute();
    return rows.map((r) => new Location(LocationId.of(r.id), StoreId.of(r.store_id), r.name, r.kind, r.active, r.created_at));
  }

  public async saveRegister(r: Register): Promise<void> {
    await this.db
      .insertInto('registers')
      .values({
        id: r.registerId.value, store_id: r.storeId.value, location_id: r.locationId.value,
        name: r.name, active: r.active, created_at: r.createdAt,
      })
      .onConflict((oc) => oc.column('id').doUpdateSet({ name: r.name, active: r.active }))
      .execute();
  }

  public async findRegisterById(id: string): Promise<Register | null> {
    const row = await this.db.selectFrom('registers').selectAll().where('id', '=', id).executeTakeFirst();
    if (row === undefined) { return null; }
    return new Register(RegisterId.of(row.id), StoreId.of(row.store_id), LocationId.of(row.location_id), row.name, row.active, row.created_at);
  }

  public async listRegistersByStore(storeId: string): Promise<Register[]> {
    const rows = await this.db.selectFrom('registers').selectAll().where('store_id', '=', storeId).execute();
    return rows.map((r) => new Register(RegisterId.of(r.id), StoreId.of(r.store_id), LocationId.of(r.location_id), r.name, r.active, r.created_at));
  }

  public async saveCurrency(c: CurrencyEntity): Promise<void> {
    const existing = await this.db
      .selectFrom('currencies').select(['id'])
      .where('business_id', '=', c.businessId.value).where('code', '=', c.code)
      .executeTakeFirst();
    if (existing === undefined) {
      await this.db.insertInto('currencies').values({
        id: crypto.randomUUID(), business_id: c.businessId.value, code: c.code,
        name: c.name, symbol: c.symbol, exchange_rate_to_base: c.exchangeRateToBase,
        is_base: c.isBase, created_at: new Date().toISOString(),
      }).execute();
    } else {
      await this.db.updateTable('currencies')
        .set({ name: c.name, symbol: c.symbol, exchange_rate_to_base: c.exchangeRateToBase, is_base: c.isBase })
        .where('id', '=', existing.id)
        .execute();
    }
  }

  public async findCurrency(businessId: string, code: string): Promise<CurrencyEntity | null> {
    const row = await this.db.selectFrom('currencies').selectAll()
      .where('business_id', '=', businessId).where('code', '=', code)
      .executeTakeFirst();
    if (row === undefined) { return null; }
    return new CurrencyEntity(BusinessId.of(row.business_id), row.code, row.name, row.symbol, row.exchange_rate_to_base, row.is_base);
  }

  public async listCurrencies(businessId: string): Promise<CurrencyEntity[]> {
    const rows = await this.db.selectFrom('currencies').selectAll().where('business_id', '=', businessId).execute();
    return rows.map((r) => new CurrencyEntity(BusinessId.of(r.business_id), r.code, r.name, r.symbol, r.exchange_rate_to_base, r.is_base));
  }
}

export class PgUserRepository implements UserRepository {
  public constructor(private readonly db: Db) {}

  public async findById(userId: string): Promise<User | null> {
    const row = await this.db.selectFrom('users').selectAll().where('id', '=', userId).executeTakeFirst();
    return row === undefined ? null : PgUserRepository.toDomain(row);
  }

  public async findByEmail(email: string): Promise<User | null> {
    const row = await this.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst();
    return row === undefined ? null : PgUserRepository.toDomain(row);
  }

  public async countAll(): Promise<number> {
    const row = await this.db.selectFrom('users').select((eb) => eb.fn.countAll<number>().as('count')).executeTakeFirst();
    return Number(row?.count ?? 0);
  }

  public async save(user: User): Promise<void> {
    await this.db
      .insertInto('users')
      .values({
        id: user.userId.value, business_id: user.businessId.value, email: user.email,
        full_name: user.fullName, role: user.role, password_hash: user.passwordHash,
        active: user.active, created_at: user.createdAt,
      })
      .onConflict((oc) => oc.column('id').doUpdateSet({
        email: user.email, full_name: user.fullName, role: user.role,
        password_hash: user.passwordHash, active: user.active,
      }))
      .execute();
  }

  private static toDomain(row: {
    id: string; business_id: string; email: string; full_name: string;
    role: 'ADMIN' | 'MANAGER' | 'CASHIER' | 'AUDITOR'; password_hash: string;
    active: boolean; created_at: string;
  }): User {
    const user = new User(
      UserId.of(row.id), BusinessId.of(row.business_id), row.email, row.full_name,
      row.role as UserRole, row.password_hash, row.created_at,
    );
    user.active = row.active;
    return user;
  }
}
