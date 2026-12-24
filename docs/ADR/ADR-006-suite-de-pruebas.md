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

# ADR-006: Suite de pruebas Vitest con adaptadores in-memory

- **Estado**: Aceptado
- **Fecha**: 2026-12-24
- **Decisor**: Arquitectura CIG POS

## Contexto

La especificación exige pruebas automatizadas de cabeceras legales y calidad
de regression en el flujo POS completo. El entorno de CI no siempre tiene
PostgreSQL disponible.

## Decisión

**Vitest** con cuatro grupos (63 pruebas):

| Grupo | Archivo | Cubre |
| --- | --- | --- |
| Dominio | `core-domain/test/money.spec.ts` (12) | Exactitud decimal, rechazo de notación científica, allocate sin pérdida |
| Dominio | `core-domain/test/aggregates.spec.ts` (20) | Venta/impuestos/cambio, cortes X/Z, crédito, catálogo, stock |
| Aplicación | `core-application/test/use-cases.spec.ts` (17) | Setup+token, login, multitienda, flujo venta completo, reembolsos, reportes |
| API | `apps/api/test/api.spec.ts` (7) | Rutas, 401, JWT anti-falsificación, scrypt |
| Legal | `tests/legal-header.spec.ts` (2) | Cabeceras de copyright en TODO archivo fuente + LICENSE/NOTICE |

Los casos de uso reciben **adaptadores in-memory** (mismas interfaces de los
puertos), así el flujo completo POS se prueba sin PostgreSQL. Los
repositorios `Pg*` comparten contrato y se validan contra la migración SQL.

## Consecuencias

- ✅ `npm test` corre en segundos sin infraestructura externa.
- ✅ La prueba legal CUMPLE el requisito literal del NOTICE: falla si algún
  archivo fuente carece de la cabecera de derechos de autor.
