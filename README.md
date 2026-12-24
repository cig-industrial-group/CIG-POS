<!--
LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS

Titular de todos los derechos: © 2026 Emmanuel Caballero De La Rosa
(Tijuana, Baja California, México).
Contacto: caballeroemmanuel966@gmail.com · emmanuel@emmanuel-mx.com

Queda ESTRICTAMENTE PROHIBIDO copiar, modificar, distribuir, sublicenciar,
vender, explotar comercialmente, realizar ingeniería inversa, descompilar
o desensamblar este software, así como eliminar u ocultar este aviso,
sin autorización previa, expresa y por escrito del titular.
Ver LICENSE.md para el texto completo de la licencia.
-->

# CIG POS — Punto de Venta Multitienda

**Sistema de punto de venta multitienda, multicaja, multiubicación y multimoneda.**
Versión `0.0.1-DEV` · Corte: 2026-12-24 · Titular: **Emmanuel Caballero De La Rosa** (Tijuana, Baja California, México).

> Licencia propietaria y confidencial. Consulte [LICENSE.md](LICENSE.md) y [NOTICE](NOTICE).
> La lógica de negocio toma como referencia funcional las capacidades de Eleventa POS
> (productos con SKU/variantes, cortes de caja X/Z, inventario en tiempo real, listas de
> precios múltiples, cuentas por cobrar/pagar, reportes gerenciales), adaptadas a una
> arquitectura web moderna 100% modular y basada en eventos.

---

## Contenido

- [Stack tecnológico](#stack-tecnológico)
- [Arquitectura](#arquitectura)
- [Reglas no negociables](#reglas-no-negociables)
- [Puesta en marcha rápida (desarrollo)](#puesta-en-marcha-rápida-desarrollo)
- [Instalación de producción (deploy.sh)](#instalación-de-producción)
- [Configuración inicial vía web (/setup)](#configuración-inicial-vía-web)
- [Comandos](#comandos)
- [Documentación completa](#documentación-completa)

---

## Stack tecnológico

| Capa | Tecnología | Motivo (ADR) |
| --- | --- | --- |
| Lenguaje | TypeScript 5.7 `strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` | Cero `any` (regla #2) |
| Dominio | Node 22+, decimal.js | Aritmética monetaria de precisión arbitraria (regla #3) |
| API | Fastify 5 en `0.0.0.0:8888` | Adaptador de entrada hexagonal |
| Base de datos | **PostgreSQL** (único motor permitido) en puerto `15432` | SQLite prohibido (regla #1) |
| Acceso a datos | Kysely (SQL tipado, sin ORM mágico) | Ver [ADR-002](docs/ADR/ADR-002-kysely-sobre-prisma.md) |
| Validación | Zod en la frontera | DTOs estrictos |
| Seguridad | scrypt + JWT HS256 timing-safe + Pino redact | NIST SP 800-63B, OWASP ASVS |
| Build | esbuild | Bundle ESM único |
| Pruebas | Vitest (63 pruebas: dominio, aplicación, API, legales) | [ADR-006](docs/ADR/ADR-006-suite-de-pruebas.md) |

## Arquitectura

Arquitectura Hexagonal (Puertos y Adaptadores) estricta, lista para microservicios:

```
cig-pos/
├── apps/
│   └── api/                    # Adaptador de ENTRADA: Fastify 0.0.0.0:8888
│       └── src/
│           ├── app.ts          # Rutas REST + errores estandarizados + auth
│           ├── env.ts          # Variables validadas con Zod (fail-fast)
│           ├── main.ts         # Bootstrap: migraciones + listen
│           └── security.ts     # scrypt + JWT HS256 timing-safe
├── packages/
│   ├── shared-i18n/            # Motor i18n ES/EN estrictamente tipado
│   ├── core-domain/            # Entidades y VOs PUROS (sin frameworks):
│   │   │                       #   Money (NUMERIC 19,4 como string),
│   │   │                       #   Sale, CashSession (X/Z), CreditAccount,
│   │   │                       #   Product/Variant/PriceList/StockLevel
│   │   └── src/
│   ├── core-application/       # Casos de uso + PUERTOS (interfaces) +
│   │                           # adaptadores in-memory para pruebas
│   └── infrastructure-db/      # Adaptador de SALIDA: PostgreSQL/Kysely,
│                               # migraciones idempotentes, repositorios
├── migrations/                 # SQL puro idempotente (IF NOT EXISTS)
├── scripts/                    # build.mjs · db-migrate.mjs · check-headers.mjs
├── tests/                      # Prueba automatizada de cabeceras legales
├── docs/                       # Documentación completa + ADRs
├── deploy.sh                   # Instalador de producción idempotente
├── LICENSE.md · NOTICE         # Licencia propietaria del titular
└── package.json                # Workspaces npm
```

La dependencia solo apunta **hacia adentro**: `api → application → domain`.
El dominio no importa Fastify, Kysely ni `pg`. Ver [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Reglas no negociables (cero tolerancia)

1. **SQLite prohibido** — único motor: PostgreSQL (`NUMERIC(19,4)` para dinero).
2. **`any` prohibido** — `strict`, `noImplicitAny`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.
3. **Flotantes prohibidos para dinero** — `Money` encapsula decimal.js; montos viajan como `string`.
4. **Sin `catch` silenciosos** — manejo estructurado, Pino con `redact`, respuestas HTTP sin stack traces.
5. **JSON con integridad** — los `.json` llevan la licencia en la propiedad reservada `cig_pos_copyright` (JSONC donde el parser lo admite).

## Puesta en marcha rápida (desarrollo)

Requisitos: Node.js ≥ 22, npm ≥ 10, PostgreSQL ≥ 14 accesible.

```bash
npm install                       # dependencias del monorepo
npm run typecheck                 # verificación estricta de tipos
npm test                          # 63 pruebas (no requieren PostgreSQL)

# Base de datos local (ejemplo con Docker):
docker run -d --name cig-pg -p 15432:5432 \
  -e POSTGRES_DB=cigpos -e POSTGRES_USER=cigpos -e POSTGRES_PASSWORD=desarrollo \
  postgres:16

export CIG_DB_HOST=127.0.0.1 CIG_DB_PORT=15432 \
       CIG_DB_NAME=cigpos CIG_DB_USER=cigpos CIG_DB_PASSWORD=desarrollo \
       CIG_JWT_SECRET="secreto-de-48-caracteres-minimo-para-HS256!!"
npm run db:migrate                # migraciones idempotentes
npm run build && npm run api:start  # API en http://0.0.0.0:8888
```

## Instalación de producción

```bash
sudo bash deploy.sh
```

Instalador **estrictamente idempotente** (puede re-ejecutarse sin dañar nada):

1. **Análisis del servidor**: detecta SO, exige ≥ 2GB RAM y ≥ 10GB de disco libre.
2. **Puertos**: valida que `8888` y `15432` estén libres antes de proceder.
3. **Endurecimiento**: usuario de servicio `cigpos` con `/usr/sbin/nologin`; UFW con
   denegación de entrada por defecto, SSH permitido, `8888/tcp` abierto y `15432`
   **restringido exclusivamente a 127.0.0.1**.
4. **PostgreSQL**: instalación, rol y base de datos con credenciales de alta entropía (256 bits).
5. **Migraciones** idempotentes + `.env` con permisos `0600` + servicio systemd.
6. **SETUP_TOKEN**: 64 caracteres hexadecimales criptográficos, validez **15 minutos**.

Guía completa: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Configuración inicial vía web

El instalador **NO** crea el usuario administrador ni las tiendas (regla de la especificación):

1. El instalador imprime un `SETUP_TOKEN` (válido 15 minutos, un solo uso).
2. Abra `http://<servidor>:8888/setup`.
3. Envíe el token + datos del ADMIN. El sistema valida el token con **comparación
   timing-safe** (`timingSafeEqual` sobre SHA-256) y crea el primer ADMIN.
4. Una vez autenticado, cree **Negocios, Tiendas, Ubicaciones y Cajas** desde
   dentro del sistema (`POST /org/stores`, `/org/locations`, `/org/registers`, `/org/currencies`).

Detalles: [docs/INITIAL_SETUP.md](docs/INITIAL_SETUP.md).

## Comandos

| Comando | Descripción |
| --- | --- |
| `npm run check:headers` | Verifica la cabecera legal en cada archivo fuente |
| `npm run typecheck` | `tsc --noEmit` con la configuración más estricta |
| `npm test` | Suite completa Vitest (63 pruebas) |
| `npm run build` | Bundle esbuild → `apps/api/dist/main.js` |
| `npm run db:migrate` | Aplica migraciones pendientes (idempotente) |
| `npm run db:migrate:status` | Estado de migraciones |
| `npm run verify:all` | check:headers + typecheck + test + build |

## Documentación completa

| Documento | Contenido |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Arquitectura hexagonal, capas, eventos |
| [docs/ADR/](docs/ADR/) | Decisiones arquitectónicas (ADR-001 a ADR-007) |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Instalador idempotente paso a paso |
| [docs/INITIAL_SETUP.md](docs/INITIAL_SETUP.md) | Flujo del SETUP_TOKEN (15 min, timing-safe) |
| [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) | Diccionario de datos y esquema (NUMERIC) |
| [docs/SECURITY.md](docs/SECURITY.md) | Modelo de seguridad (ISO 27001 / NIST / OWASP) |
| [docs/API.md](docs/API.md) | Referencia completa de la API REST |

---

© 2026 Emmanuel Caballero De La Rosa — Tijuana, Baja California, México.
Uso prohibido sin autorización escrita del titular. Ver [LICENSE.md](LICENSE.md).
