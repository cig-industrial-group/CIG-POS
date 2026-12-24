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

# ADR-005: Migraciones SQL idempotentes con tabla de control

- **Estado**: Aceptado
- **Fecha**: 2026-12-24
- **Decisor**: Arquitectura CIG POS

## Contexto

El instalador `deploy.sh` es estrictamente idempotente; las migraciones que
ejecuta al arrancar la API también deben serlo (re-ejecutar jamás rompe nada).

## Decisión

1. Cada migración es un archivo SQL puro `migrations/NNNN_nombre.sql`, 100%
   idempotente por sí mismo (`CREATE TABLE IF NOT EXISTS`,
   `CREATE INDEX IF NOT EXISTS`, `INSERT ... ON CONFLICT DO NOTHING`).
2. El runner (`scripts/db-migrate.mjs` y `infrastructure-db/src/migrations.ts`)
   crea `schema_migrations` si no existe y registra cada archivo aplicado;
   re-ejecutar salta los ya registrados (doble protección).
3. Cada migración corre en una transacción junto con su registro.

## Alternativas consideradas

- **Prisma Migrate**: genera SQL opaco y exige el engine; descartado con ADR-002.
- **db-migrate / node-pg-migrate**: DSL adicional innecesario; SQL puro es
  auditable por cualquier DBA.

## Consecuencias

- ✅ `deploy.sh` puede re-ejecutarse tras un fallo a mitad de instalación.
- ✅ El estado (`--status`) lista aplicadas y pendientes.
- ⚠️ Cambiar una migración ya aplicada exige una nueva (disciplina estándar).
