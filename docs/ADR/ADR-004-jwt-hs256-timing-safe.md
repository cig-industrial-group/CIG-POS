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

# ADR-004: JWT HS256 propio con verificación timing-safe

- **Estado**: Aceptado
- **Fecha**: 2026-12-24
- **Decisor**: Arquitectura CIG POS

## Contexto

La API necesita sesiones para ADMIN/MANAGER/CASHIER/AUDITOR. El entorno es
monolito modular (un solo despliegue), no hay multi-tenant federado.

## Decisión

JWT **HS256** implementado con `node:crypto` (~40 líneas en
`apps/api/src/security.ts`), sin dependencias externas:

- Firma HMAC-SHA256; verificación con `crypto.timingSafeEqual` (longitudes
  iguales; comparación dummy cuando difieren, para no filtrar información).
- Payload mínimo: `sub` (userId), `role`, `biz` (businessId), `iat`, `exp`.
- `CIG_JWT_SECRET` ≥ 32 bytes exigido por Zod en el arranque (fail-fast).
- Contraseñas: **scrypt** (N=16384, r=8, p=1, keylen 64) con sal aleatoria
  de 16 bytes; verificación también timing-safe.
- El SETUP_TOKEN se valida comparando SHA-256 con `timingSafeEqualHex`
  (el hash iguala longitudes y evita timing leaks del token plano).

## Alternativas consideradas

- **RS256**: mejor para multi-servicio con verificación pública; HS256
  basta en un despliegue único y evita gestión de claves asimétricas.
- **jsonwebtoken (npm)**: dependencia extra por 40 líneas triviales; el
  control total permite el timing-safe estricto y cero supply-chain.

## Consecuencias

- ✅ Cero dependencias de seguridad criptográfica externas.
- ✅ Tokens rechazados si `exp` venció, payload alterado o firma inválida.
- ⚠️ Rotación de secreto requiere reinicio (futuro: kid + jwks interno).
