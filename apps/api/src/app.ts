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
 * Aplicación Fastify (adaptador de entrada HTTP).
 * - Escucha 0.0.0.0:8888.
 * - Pino con redact (tokens/contraseñas jamás en logs).
 * - Respuestas estandarizadas; stack traces NUNCA al cliente.
 * - Rate limiting y helmet (endurecimiento).
 * - Rutas: /setup, /auth, /org, /catalog, /sales, /cash, /credit, /reports.
 */

import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { DomainError, UnauthorizedError, ForbiddenError } from '@cig-pos/core-domain';
import {
  GetSetupStatusUseCase, CompleteSetupUseCase, LoginUseCase,
  CreateStoreUseCase, CreateLocationUseCase, CreateRegisterUseCase, CreateCurrencyUseCase,
  ListStoresUseCase, ListLocationsUseCase, ListRegistersUseCase,
  CreateProductUseCase, CreatePriceListUseCase, SetPriceUseCase, AdjustStockUseCase, GetStockUseCase,
  CreateSaleUseCase, OpenCashSessionUseCase, GetXReportUseCase, CloseCashSessionUseCase,
  RecordCashMovementUseCase, RefundSaleUseCase,
  CreateCreditAccountUseCase, RegisterCreditPaymentUseCase, GetCreditAccountUseCase,
  GetSalesSummaryUseCase, GetLowStockAlertsUseCase,
  InMemoryEventBus, SystemClock, CryptoIdGenerator,
} from '@cig-pos/core-application';
import type {
  UserRepository, OrganizationRepository, CatalogRepository, SalesRepository,
  CreditRepository, SetupTokenStore, PasswordHasher, SessionTokenService, EventBus,
} from '@cig-pos/core-application';
import { PgEventStoreBus } from '@cig-pos/infrastructure-db';
import type { CigDatabase } from '@cig-pos/infrastructure-db';
import { I18nService, type SupportedLocale } from '@cig-pos/shared-i18n';
import type { Kysely } from 'kysely';
import type { CigEnv } from './env.js';

export interface AppDependencies {
  readonly db: Kysely<CigDatabase>;
  readonly env: CigEnv;
  readonly users: UserRepository;
  readonly org: OrganizationRepository;
  readonly catalog: CatalogRepository;
  readonly sales: SalesRepository;
  readonly credit: CreditRepository;
  /** Store del SETUP_TOKEN (Pg en producción, in-memory en pruebas). */
  readonly setupTokens: SetupTokenStore;
  /** hasher de contraseñas (scrypt en producción). */
  readonly hasher: PasswordHasher;
  /** emisor de tokens de sesión (JWT HS256 en producción). */
  readonly sessionTokens: SessionTokenService;
}

/** Extrae el locale desde la cabecera Accept-Language (es → ES, fallback ES). */
function localeOf(request: FastifyRequest): SupportedLocale {
  const header: string | undefined = request.headers['accept-language'];
  if (header !== undefined && header.toLowerCase().startsWith('en')) { return 'en'; }
  return 'es';
}

export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: deps.env.CIG_LOG_LEVEL,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'body.password',
          'body.adminPassword',
          'body.setupToken',
          'body.token',
          'body.passwordHash',
          'body.creditCard',
        ],
        censor: '[REDACTED]',
      },
    },
  });

  const i18n = new I18nService('es');
  const clock = new SystemClock();
  const ids = new CryptoIdGenerator();
  const bus: EventBus = new InMemoryEventBus();
  const eventStore = new PgEventStoreBus(deps.db);
  // Persistir cada evento de dominio en PostgreSQL (auditoría).
  (bus as InMemoryEventBus).on('*', async (event) => {
    await eventStore.persist(event as unknown as { eventName: string; aggregateId: string } & Record<string, unknown>);
  });

  const hasher: PasswordHasher = deps.hasher;
  const tokens: SessionTokenService = deps.sessionTokens;
  const setupTokens: SetupTokenStore = deps.setupTokens;

  // ---- Plugins de endurecimiento ----
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(rateLimit, {
    max: deps.env.CIG_RATE_LIMIT_MAX,
    timeWindow: deps.env.CIG_RATE_LIMIT_WINDOW_MS,
  });

  // ---- Manejo de errores estandarizado (REGLA #4: sin catch silenciosos,
  //      sin stack traces al cliente) ----
  app.setErrorHandler((error: unknown, request: FastifyRequest, reply: FastifyReply): void => {
    const locale = localeOf(request);
    if (error instanceof DomainError) {
      request.log.warn({ code: error.code, path: request.url }, error.message);
      void reply.status(error.httpStatus).send({
        ok: false,
        error: { code: error.code, message: i18n.translate(locale, error.i18nKey), details: error.message },
      });
      return;
    }
    // Errores no de dominio: log completo interno, respuesta genérica al cliente.
    request.log.error({ err: error, path: request.url }, 'Unhandled error');
    void reply.status(500).send({
      ok: false,
      error: { code: 'INTERNAL', message: i18n.translate(locale, 'errors.internal') },
    });
  });

  app.setNotFoundHandler((request: FastifyRequest, reply: FastifyReply): void => {
    void reply.status(404).send({
      ok: false,
      error: { code: 'NOT_FOUND', message: i18n.translate(localeOf(request), 'errors.notFound') },
    });
  });

  // ---- Hook de autenticación (Bearer JWT) ----
  app.decorateRequest('session', null);
  app.addHook('preHandler', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const publicPaths = ['/health', '/setup/status', '/setup', '/auth/login'];
    const path: string = request.url.split('?')[0] ?? '';
    if (publicPaths.includes(path)) { return; }
    const auth: string | undefined = request.headers['authorization'];
    if (auth === undefined || !auth.startsWith('Bearer ')) {
      void reply.status(401).send({ ok: false, error: { code: 'UNAUTHORIZED', message: i18n.translate(localeOf(request), 'errors.unauthorized') } });
      return;
    }
    const session = await tokens.verify(auth.slice('Bearer '.length));
    if (session === null) {
      void reply.status(401).send({ ok: false, error: { code: 'UNAUTHORIZED', message: i18n.translate(localeOf(request), 'errors.unauthorized') } });
      return;
    }
    (request as unknown as { session: { userId: string; role: string; businessId: string } }).session = session;
  });

  const requireRole = (request: FastifyRequest, roles: readonly string[]): void => {
    const session = (request as unknown as { session?: { role: string } }).session;
    if (session === undefined || !roles.includes(session.role)) {
      throw new ForbiddenError('Insufficient role');
    }
  };

  // ---- Casos de uso cableados ----
  const uc = {
    getSetupStatus: new GetSetupStatusUseCase(deps.users),
    completeSetup: new CompleteSetupUseCase(deps.users, deps.org, hasher, setupTokens, clock, ids, bus),
    login: new LoginUseCase(deps.users, hasher, tokens),
    createStore: new CreateStoreUseCase(deps.org, clock, ids),
    createLocation: new CreateLocationUseCase(deps.org, clock, ids),
    createRegister: new CreateRegisterUseCase(deps.org, clock, ids),
    createCurrency: new CreateCurrencyUseCase(deps.org, clock),
    listStores: new ListStoresUseCase(deps.org),
    listLocations: new ListLocationsUseCase(deps.org),
    listRegisters: new ListRegistersUseCase(deps.org),
    createProduct: new CreateProductUseCase(deps.catalog, clock, ids),
    createPriceList: new CreatePriceListUseCase(deps.catalog, clock, ids),
    setPrice: new SetPriceUseCase(deps.catalog),
    adjustStock: new AdjustStockUseCase(deps.catalog, clock, ids, bus),
    getStock: new GetStockUseCase(deps.catalog),
    createSale: new CreateSaleUseCase(deps.sales, deps.catalog, deps.credit, deps.org, clock, ids, bus),
    openCash: new OpenCashSessionUseCase(deps.sales, deps.org, clock, ids, bus),
    xReport: new GetXReportUseCase(deps.sales),
    closeCash: new CloseCashSessionUseCase(deps.sales, clock, bus),
    cashMovement: new RecordCashMovementUseCase(deps.sales, clock),
    refundSale: new RefundSaleUseCase(deps.sales, deps.catalog, deps.credit, deps.org, clock, bus),
    createCreditAccount: new CreateCreditAccountUseCase(deps.credit, clock, ids),
    registerCreditPayment: new RegisterCreditPaymentUseCase(deps.credit, clock, ids, bus),
    getCreditAccount: new GetCreditAccountUseCase(deps.credit),
  };

  // =================== RUTAS ===================

  app.get('/health', async (): Promise<{ ok: boolean; status: string; version: string }> => ({
    ok: true, status: 'healthy', version: '0.0.1',
  }));

  // ---- Setup inicial (regla: sin ADMIN pre-creado; token 15 min) ----
  app.get('/setup/status', async (): Promise<{ ok: boolean; setupCompleted: boolean }> => {
    const status = await uc.getSetupStatus.execute();
    return { ok: true, setupCompleted: status.setupCompleted };
  });

  app.post('/setup', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const result = await uc.completeSetup.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  // ---- Autenticación ----
  app.post('/auth/login', async (request: FastifyRequest): Promise<{ ok: boolean; data: { token: string; user: { email: string; role: string; businessId: string } } }> => {
    const result = await uc.login.execute(request.body as never);
    return { ok: true, data: result };
  });

  // ---- Organización (requiere sesión; ADMIN/_MANAGER para crear) ----
  app.post('/org/stores', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    const result = await uc.createStore.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  app.get('/org/stores/:businessId', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    const { businessId } = request.params as { businessId: string };
    return { ok: true, data: await uc.listStores.execute(businessId) };
  });

  app.post('/org/locations', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    const result = await uc.createLocation.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  app.get('/org/locations/:storeId', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    const { storeId } = request.params as { storeId: string };
    return { ok: true, data: await uc.listLocations.execute(storeId) };
  });

  app.post('/org/registers', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    const result = await uc.createRegister.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  app.get('/org/registers/:storeId', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    const { storeId } = request.params as { storeId: string };
    return { ok: true, data: await uc.listRegisters.execute(storeId) };
  });

  app.post('/org/currencies', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    requireRole(request, ['ADMIN']);
    const result = await uc.createCurrency.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  // ---- Catálogo ----
  app.post('/catalog/products', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    const result = await uc.createProduct.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  app.post('/catalog/price-lists', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    const result = await uc.createPriceList.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  app.post('/catalog/prices', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    return { ok: true, data: await uc.setPrice.execute(request.body as never) };
  });

  app.post('/inventory/adjustments', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    return { ok: true, data: await uc.adjustStock.execute(request.body as never) };
  });

  app.get('/inventory/stock/:locationId', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    const { locationId } = request.params as { locationId: string };
    return { ok: true, data: await uc.getStock.execute(locationId) };
  });

  // ---- Caja ----
  app.post('/cash/sessions/open', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const result = await uc.openCash.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  app.get('/cash/x-report/:registerId', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    const { registerId } = request.params as { registerId: string };
    return { ok: true, data: await uc.xReport.execute(registerId) };
  });

  app.post('/cash/sessions/close', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    return { ok: true, data: await uc.closeCash.execute(request.body as never) };
  });

  app.post('/cash/movements/in', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    return { ok: true, data: await uc.cashMovement.execute(request.body as never, 'IN') };
  });

  app.post('/cash/movements/out', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    return { ok: true, data: await uc.cashMovement.execute(request.body as never, 'OUT') };
  });

  // ---- Ventas ----
  app.post('/sales', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const result = await uc.createSale.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  app.post('/sales/refund', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    return { ok: true, data: await uc.refundSale.execute(request.body as never) };
  });

  // ---- Crédito ----
  app.post('/credit/accounts', async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    requireRole(request, ['ADMIN', 'MANAGER']);
    const result = await uc.createCreditAccount.execute(request.body as never);
    await reply.status(201).send({ ok: true, data: result });
  });

  app.get('/credit/accounts/:id', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    const { id } = request.params as { id: string };
    return { ok: true, data: await uc.getCreditAccount.execute(id) };
  });

  app.post('/credit/payments', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    return { ok: true, data: await uc.registerCreditPayment.execute(request.body as never) };
  });

  // ---- Reportes gerenciales ----
  app.get('/reports/sales-summary', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    requireRole(request, ['ADMIN', 'MANAGER', 'AUDITOR']);
    const query = request.query as { storeId?: string; from?: string; to?: string };
    if (query.storeId === undefined || query.from === undefined || query.to === undefined) {
      throw new UnauthorizedError('storeId, from and to are required');
    }
    const reports = new GetSalesSummaryUseCase({
      salesSummary: async (storeId: string, from: string, to: string) => {
        const { PgReportsQuery } = await import('@cig-pos/infrastructure-db');
        return new PgReportsQuery(deps.db).salesSummary(storeId, from, to);
      },
      lowStockAlerts: async (businessId: string) => {
        const { PgReportsQuery } = await import('@cig-pos/infrastructure-db');
        return new PgReportsQuery(deps.db).lowStockAlerts(businessId);
      },
    });
    return { ok: true, data: await reports.execute({ storeId: query.storeId, from: query.from, to: query.to }) };
  });

  app.get('/reports/low-stock/:businessId', async (request: FastifyRequest): Promise<{ ok: boolean; data: unknown }> => {
    requireRole(request, ['ADMIN', 'MANAGER', 'AUDITOR']);
    const { businessId } = request.params as { businessId: string };
    const { PgReportsQuery } = await import('@cig-pos/infrastructure-db');
    const reports = new GetLowStockAlertsUseCase(new PgReportsQuery(deps.db));
    return { ok: true, data: await reports.execute(businessId) };
  });

  return app;
}
