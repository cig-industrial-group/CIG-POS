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

# ADR-001: decimal.js para toda la aritmética monetaria

- **Estado**: Aceptado
- **Fecha**: 2026-12-24
- **Decisor**: Arquitectura CIG POS

## Contexto

La regla no negociable #3 prohíbe flotantes para dinero. JavaScript `number`
es IEEE 754 de doble precisión: `0.1 + 0.2 === 0.30000000000000004`. Un POS
que suma centavos con flotantes acumula errores de redondeo que aparecen en
cortes de caja y conciliaciones bancarias.

## Decisión

Toda la aritmética monetaria del dominio se encapsula en el Value Object
`Money` (paquete `core-domain`), que delega a **decimal.js** configurado con
`precision: 28` y `rounding: ROUND_HALF_UP`. La representación externa es
siempre `string` canónico de 4 decimales — espejo exacto de `NUMERIC(19,4)`
de PostgreSQL. Los constructores rechazan notación científica y más de 4
decimales. `Money.allocateProportionally` reparte montos sin perder centavos
(la última parte absorbe el residuo), imprescindible para descuentos e
impuestos por línea.

## Alternativas consideradas

- **Centavos enteros (`bigint`)**: viable, pero obliga a convertir en cada
  frontera de presentación y persistencia; decimal.js mantiene la escala 4
  nativa de PostgreSQL.
- **big.js**: API similar; decimal.js ofrece mejor soporte de `toDecimalPlaces`
  y es la recomendación habitual para NUMERIC(19,4).
- **Dinero.js**: impone su propio modelo de divisas; innecesario aquí porque
  la multimoneda del sistema es por negocio (tabla `currencies`).

## Consecuencias

- ✅ `0.1 + 0.2 = 0.3000` exacto (probado en `money.spec.ts`).
- ✅ Acumulación de 1000 × `0.1` da exactamente `100.0000`.
- ⚠️ Los desarrolladores no deben crear `Decimal` fuera de `Money`
  (revisión de código lo vigila; el dominio no exporta `Decimal`).
