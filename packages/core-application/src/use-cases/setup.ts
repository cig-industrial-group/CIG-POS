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
 * Casos de uso de CONFIGURACIÓN INICIAL y AUTENTICACIÓN.
 * Regla de la especificación: el instalador NO crea usuarios ni tiendas;
 * el primer ADMIN se crea en /setup con SETUP_TOKEN de 15 minutos.
 */

import {
  Business, BusinessId, User, UserId,
  BusinessRuleError, InvalidInputError, UnauthorizedError,
  type UserRole,
} from '@cig-pos/core-domain';
import type { UserCreatedEvent } from '@cig-pos/core-domain';
import { CompleteSetupSchema, LoginSchema, type CompleteSetupInput, type LoginInput } from '../dtos.js';
import { timingSafeEqualHex, sha256Hex } from '../token-compare.js';
import type {
  Clock, EventBus, IdGenerator, OrganizationRepository, PasswordHasher,
  SessionTokenService, SetupTokenStore, UserRepository,
} from '../ports.js';

/** Utilidad interna: parse Zod → InvalidInputError. */
function parseOrThrow<T>(schema: { safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: { path: (string | number)[]; message: string }[] } } }, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new InvalidInputError(`Validation failed: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return result.data;
}

/**
 * Caso de uso: estado del setup (¿hay ADMIN ya creado?).
 * Permite a la ruta /setup saber si debe responder 409.
 */
export class GetSetupStatusUseCase {
  public constructor(private readonly users: UserRepository) {}

  public async execute(): Promise<{ setupCompleted: boolean }> {
    const count = await this.users.countAll();
    return { setupCompleted: count > 0 };
  }
}

/**
 * Caso de uso: completar el setup inicial.
 * Valida el SETUP_TOKEN (el puerto hace la comparación timing-safe),
 * exige que NO exista ningún usuario previo y crea el primer ADMIN
 * más el negocio (Business) raíz.
 */
export class CompleteSetupUseCase {
  public constructor(
    private readonly users: UserRepository,
    private readonly org: OrganizationRepository,
    private readonly hasher: PasswordHasher,
    private readonly setupTokens: SetupTokenStore,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly events: EventBus,
  ) {}

  public async execute(raw: CompleteSetupInput): Promise<{
    businessId: string;
    adminUserId: string;
    adminEmail: string;
  }> {
    const input = parseOrThrow(CompleteSetupSchema, raw);

    // 1. ¿Ya hay admin? Entonces el setup ya se completó.
    const existing = await this.users.countAll();
    if (existing > 0) {
      throw new BusinessRuleError('Initial setup already completed', 'errors.setupAlreadyCompleted');
    }

    // 2. Validar SETUP_TOKEN: hash SHA-256 del token recibido vs hash activo
    //    (comparación timing-safe; el hash inmoviliza la longitud).
    const activeHash = await this.setupTokens.activeTokenHash();
    if (activeHash === null) {
      throw new UnauthorizedError('Setup token unavailable or already consumed');
    }
    const candidateHash = sha256Hex(input.setupToken);
    if (!timingSafeEqualHex(candidateHash, activeHash)) {
      throw new UnauthorizedError('Invalid setup token');
    }

    // 3. Crear negocio + ADMIN (un solo usuario, id generado por el puerto).
    const businessId = BusinessId.of(this.ids.uuid());
    const business = new Business(businessId, input.businessName, null, this.clock.isoNow());
    await this.org.saveBusiness(business);

    const adminUser = new User(
      UserId.of(this.ids.uuid()),
      businessId,
      input.adminEmail.toLowerCase(),
      input.adminFullName,
      'ADMIN',
      await this.hasher.hash(input.adminPassword),
      this.clock.isoNow(),
    );
    await this.users.save(adminUser);

    // 4. Consumir el token (un solo uso).
    await this.setupTokens.consume();

    const event: UserCreatedEvent = {
      eventName: 'user.created',
      occurredAt: this.clock.isoNow(),
      aggregateId: adminUser.userId.value,
      userId: adminUser.userId.value,
      email: adminUser.email,
      role: 'ADMIN',
    };
    await this.events.publish(event);

    return { businessId: businessId.value, adminUserId: adminUser.userId.value, adminEmail: adminUser.email };
  }
}

/**
 * Caso de uso: login. Verifica credenciales con comparación timing-safe
 * (el hasher la implementa) y emite un JWT de sesión.
 */
export class LoginUseCase {
  public constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: SessionTokenService,
  ) {}

  public async execute(raw: LoginInput): Promise<{ token: string; user: { email: string; role: UserRole; businessId: string } }> {
    const input = parseOrThrow(LoginSchema, raw);
    const user = await this.users.findByEmail(input.email.toLowerCase());
    if (user === null) {
      // Hash dummy para igualar tiempo de respuesta (anti user-enumeration).
      await this.hasher.verify(input.password, 'scrypt$dummy$dummy$dummy');
      throw new UnauthorizedError('Invalid credentials');
    }
    if (!user.active) {
      throw new UnauthorizedError('User is inactive');
    }
    const okPassword = await this.hasher.verify(input.password, user.passwordHash);
    if (!okPassword) {
      throw new UnauthorizedError('Invalid credentials');
    }
    const token = await this.tokens.issue({ userId: user.userId.value, role: user.role, businessId: user.businessId.value });
    return { token, user: { email: user.email, role: user.role, businessId: user.businessId.value } };
  }
}
