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

# Modelo de seguridad — CIG POS

Alineado con **ISO 27001** (controles técnicos), **NIST SP 800-53** (AC/IA/AU)
y **OWASP ASVS** (V2, V3, V5, V7).

## Gestión de identidad (NIST SP 800-63B)

| Control | Implementación |
| --- | --- |
| Hash de contraseñas | **scrypt** (N=16384, r=8, p=1, keylen 64) con sal de 16 bytes aleatoria |
| Política de contraseñas | Zod: ≥ 12 caracteres + mayúscula + minúscula + dígito + símbolo |
| Comparación | `crypto.timingSafeEqual` en verify — timing constante |
| Anti-enumeración de usuarios | Login con hash dummy cuando el email no existe (mismo tiempo de respuesta) |
| Sesiones | JWT **HS256** firmado con secreto ≥ 32 bytes; expiración 8 h por defecto |
| Verificación JWT | `timingSafeEqual` + validación de `exp`, rol y firma; rechazo de payload alterado (probado) |

## Control de acceso (RBAC)

| Ruta | Roles permitidos |
| --- | --- |
| `/health`, `/setup/status`, `/setup`, `/auth/login` | público |
| `/sales`, `/cash/sessions/open`, `/cash/x-report/:id`, `/cash/movements/in`, `/credit/payments` | sesión válida (incluye CASHIER) |
| `/org/*` (creación), `/catalog/*`, `/inventory/adjustments`, `/cash/sessions/close`, `/cash/movements/out`, `/sales/refund`, `/credit/accounts` | ADMIN, MANAGER |
| `/org/currencies` | ADMIN |
| `/reports/*` | ADMIN, MANAGER, AUDITOR |

## Endurecimiento del servidor (deploy.sh)

- Usuario de servicio `cigpos` con `/usr/sbin/nologin` (sin login interactivo).
- UFW: denegación de entrada por defecto; SSH y 8888/tcp permitidos;
  **PostgreSQL 15432 solo accesible desde 127.0.0.1**.
- `.env` con permisos `0600` propiedad del usuario de servicio.
- systemd: `NoNewPrivileges=true`, `ProtectSystem=strict`, `Restart=on-failure`.
- Credenciales de BD y JWT de 256 bits generadas con `/dev/urandom`.

## Registro y auditoría (regla #4: sin ocultar errores)

- **Pino con `redact`**: `authorization`, `cookie`, `password`,
  `adminPassword`, `setupToken`, `token` → `[REDACTED]` antes de escribir log.
- Todo error se registra con nivel y contexto; los `DomainError` a `warn`
  con código, los inesperados a `error` con el objeto completo.
- **Respuestas HTTP estandarizadas** `{ ok: false, error: { code, message } }`;
  el stack trace NUNCA sale del servidor (error 500 genérico).
- Tabla `domain_events`: auditoría persistente de eventos de negocio.

## Protección de la API (OWASP ASVS)

| Riesgo OWASP | Mitigación |
| --- | --- |
| Inyección SQL | Kysely parametriza TODAS las queries; sin concatenación manual |
| Broken Access Control | Hook preHandler global + `requireRole` por ruta |
| Validación de entrada | Zod en DTOs de TODOS los casos de uso (fallo → 400 estructurado) |
| Rate limiting | `@fastify/rate-limit` 300 req/min por IP (configurable) |
| Cabeceras de seguridad | `@fastify/helmet` (HSTS, nosniff, frame deny) |
| Dinero corrupto | Money/NUMERIC(19,4) + CHECK constraints en BD |

## Flujo de setup (ventana mínima)

`SETUP_TOKEN` de 256 bits, un solo uso, validez de 15 minutos, almacenado
solo como SHA-256 y comparado con `timingSafeEqual` (ADR-007).

## Divulgación responsable

Vulnerabilidades: contactar a **Emmanuel Caballero De La Rosa**
(caballeroemmanuel966@gmail.com · emmanuel@emmanuel-mx.com).
