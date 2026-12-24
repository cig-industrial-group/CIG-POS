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

# ADR-007: Setup inicial con SETUP_TOKEN de un solo uso y 15 minutos

- **Estado**: Aceptado
- **Fecha**: 2026-12-24
- **Decisor**: Arquitectura CIG POS

## Contexto

La especificación manda: el instalador NO crea el ADMIN ni las tiendas; la
creación del primer ADMIN requiere un `SETUP_TOKEN` validado con
`timingSafeEqual` y con validez estricta de 15 minutos.

## Decisión

1. `deploy.sh` genera el token con `/dev/urandom` (32 bytes → 64 hex, 256 bits
   de entropía) y almacena **solo su SHA-256** en `setup_state` junto con la
   fecha de generación.
2. `POST /setup` exige: cero usuarios existentes + token válido. El caso de
   uso hashea el token recibido (SHA-256) y compara con `timingSafeEqualHex`
   — timing constante sin exponer longitud ni contenido.
3. `PgSetupTokenStore.activeTokenHash()` devuelve el hash solo si:
   existe, `setup_completed = FALSE`, y `now − generado ≤ 15 min`.
4. Tras crear el ADMIN, `consume()` marca `setup_completed = TRUE`: el token
   muere para siempre (un solo uso).
5. Tiendas, ubicaciones, cajas y monedas se crean exclusivamente con sesión
   ADMIN/MANAGER vía `/org/*` — nunca desde el instalador.

## Alternativas consideradas

- Token en variable de entorno: queda en disco sin expiración; la tabla
  permite revocar y expirar con precisión.
- TOTP: complejidad innecesaria para un flujo de una sola vez.

## Consecuencias

- ✅ Ventana de ataque de 15 minutos, un solo uso, comparación timing-safe.
- ✅ Re-ejecutar `deploy.sh` con setup completado no regenera el token.
