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
 * bundle ESM con esbuild, con todas las dependencias externas resueltas
 * por Node (node_modules) y sourcemaps.
 */

import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const outdir = join(root, 'apps', 'api', 'dist');
mkdirSync(outdir, { recursive: true });

const shared = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: 'linked',
  legalComments: 'none',
  logLevel: 'info',
  packages: 'external',
};

await build({
  ...shared,
  entryPoints: [join(root, 'apps', 'api', 'src', 'main.ts')],
  outfile: join(outdir, 'main.js'),
  banner: {
    // Import de URL para ESM de Node con dependencias externas CJS.
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});

console.log('[cig-pos] build completo: apps/api/dist/main.js');
