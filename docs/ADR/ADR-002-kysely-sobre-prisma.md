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

# ADR-002: Kysely como capa de acceso a PostgreSQL

- **Estado**: Aceptado
- **Fecha**: 2026-12-24
- **Decisor**: Arquitectura CIG POS

## Contexto

La especificación permite "Prisma o Kysely con tipado estricto". El motor de
base de datos es exclusivamente PostgreSQL (regla #1) y los montos deben ser
`NUMERIC(19,4)` transportados como `string` (regla #3).

## Decisión

**Kysely**. Motivos:

1. **Tipado de NUMERIC fiel**: en nuestra interfaz `CigDatabase`, `Numeric =
   ColumnType<string, string, string>` obliga al compilador a rechazar
   `number` en columnas monetarias. Prisma tipa `Decimal` de forma nativa,
   pero su runtime y su engine binario añaden ~50MB al despliegue.
2. **SQL puro y migraciones SQL**: el DDL es auditado por DBAs con
   `IF NOT EXISTS` (idempotente), sin DSL intermedio.
3. **Sin engine externo**: Kysely es una librería pura de construcción de
   queries; el bundle de producción es más liviano y el `deploy.sh` más simple.
4. **Alineación hexagonal**: los repositorios implementan puertos de
   `core-application`; Kysely no genera modelos que filtren a las capas
   internas (evita el anti-patrón "el modelo de Prisma es el dominio").

## Consecuencias

- ✅ Esquema 100% tipado compilado (`CigDatabase`), cero `any`.
- ✅ Migraciones legibles en SQL estándar PostgreSQL.
- ⚠️ Los repositorios escriben más código manual que con Prisma
  (hidratación de agregados), compensado con pruebas de integración.
