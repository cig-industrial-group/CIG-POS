#!/usr/bin/env node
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
 * Build de producción: empaqueta la API (apps/api/src/main.ts) en un único
 * bundle ESM con esbuild, con las dependencias externas resueltas por Node
 * (node_modules) y sourcemaps.
 *
 * CORRECCIÓN V0.0.1-DEV (2026-12-24): los paquetes del workspace
 * (@cig-pos/*) ya NO se dejan fuera del bundle. Antes 'packages: "external"'
 * hacía que el bundle importara '@cig-pos/core-domain' etc. en runtime;
 * esos paquetes exportan "./src/index.ts" (TypeScript), que Node 22 no
 * puede ejecutar sin flags experimentales → el servicio moría con
 * ERR_UNKNOWN_FILE_EXTENSION al arrancar. Ahora el código del monorepo se
 * resuelve por 'alias' directamente a las fuentes .ts y se EMPAQUETA dentro
 * del bundle; solo las dependencias de npm quedan externas. Además, la
 * cabecera de licencia propietaria se preserva en el artefacto final vía
 * banner (antes 'legalComments: none' la eliminaba).
 */

import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const outdir = join(root, 'apps', 'api', 'dist');
mkdirSync(outdir, { recursive: true });

const LEGAL_BANNER = `/*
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
`;

await build({
  entryPoints: [join(root, 'apps', 'api', 'src', 'main.ts')],
  outfile: join(outdir, 'main.js'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: 'linked',
  legalComments: 'none',
  logLevel: 'info',
  // Solo las dependencias de npm quedan externas (node_modules).
  packages: 'external',
  // El código del monorepo (@cig-pos/*) se resuelve a las FUENTES .ts y se
  // empaqueta dentro del bundle: el dist no debe importar .ts en runtime.
  alias: {
    '@cig-pos/core-domain': join(root, 'packages', 'core-domain', 'src', 'index.ts'),
    '@cig-pos/core-application': join(root, 'packages', 'core-application', 'src', 'index.ts'),
    '@cig-pos/infrastructure-db': join(root, 'packages', 'infrastructure-db', 'src', 'index.ts'),
    '@cig-pos/shared-i18n': join(root, 'packages', 'shared-i18n', 'src', 'index.ts'),
  },
  banner: {
    // Cabecera legal preservada + import de URL para ESM con dependencias CJS.
    js: `${LEGAL_BANNER}\nimport { createRequire } from 'node:module'; const require = createRequire(import.meta.url);`,
  },
});

console.log('[cig-pos] build completo: apps/api/dist/main.js');
