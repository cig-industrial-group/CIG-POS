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

# ADR-003: NUMERIC(19,4) para todas las columnas monetarias

- **Estado**: Aceptado
- **Fecha**: 2026-12-24
- **Decisor**: Arquitectura CIG POS

## Contexto

La regla #3 exige el tipo nativo `NUMERIC(19,4)` de PostgreSQL y prohíbe
flotantes. La escala 4 cubre divisas con 2 decimales (MXN, USD) y deja
margen para divisas de 3-4 decimales y tasas de cambio (CLF, BHD) sin
pérdida de precisión intermedia.

## Decisión

Todas las columnas monetarias del esquema son `NUMERIC(19,4)` con CHECKs de
no-negatividad cuando el negocio lo exige (precios, montos de pago, fondos).
La precisión 19 admite hasta 10^15 unidades — diez veces el PBI mundial, sin
riesgo de desbordamiento. En TypeScript el valor viaja como `string` y toda
operación pasa por `Money`. Los CHECK constraints (`price >= 0`,
`exchange_rate_to_base > 0`) defienden la invariantes también en la BD, no
solo en el dominio.

## Alternativas consideradas

- `NUMERIC(12,2)`: escala insuficiente para tasas multimoneda.
- `BIGINT` de centavos: escala fija 2; obliga a conversiones constantes.
- `DOUBLE PRECISION`: PROHIBIDO por la regla (error IEEE 754).

## Consecuencias

- ✅ Los totales de corte Z cuadran al centavo con las líneas.
- ⚠️ `node-postgres` devuelve NUMERIC como string (correcto para nosotros);
  cualquier consumidor externo debe parsear con biblioteca decimal, nunca
  `parseFloat`.
