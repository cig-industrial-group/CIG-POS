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
 * Verificador de cabeceras legales (REGLA DE CABECERA OBLIGATORIA).
 * Recorre todos los archivos fuente y falla si alguno carece de la
 * cabecera de derechos de autor del titular.
 * El proyecto incluye una prueba automatizada que replica esta verificación.
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';

const ROOT = join(process.cwd());
const EXCLUDED_DIRS = new Set([
  'node_modules', 'dist', '.git', 'coverage', '.vitest', 'upload', 'download',
]);
/** Lockfiles y artefactos generados: no son archivos fuente editables. */
const EXCLUDED_FILES = new Set(['package-lock.json']);

/** Extensiones que exigen cabecera (regla de la especificación). */
const HEADER_EXTENSIONS = new Set(['.ts', '.js', '.mjs', '.sh', '.prisma', '.sql', '.json']);

/** Elementos obligatorios de la cabecera. */
const REQUIRED = [
  'LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS',
  'Emmanuel Caballero De La Rosa',
  'Tijuana, Baja California, México',
  'caballeroemmanuel966@gmail.com',
  'emmanuel@emmanuel-mx.com',
];

async function* walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) { continue; }
      yield* walk(join(dir, entry.name));
    } else if (entry.isFile()) {
      yield join(dir, entry.name);
    }
  }
}

async function main() {
  const violations = [];
  let checked = 0;

  for await (const file of walk(ROOT)) {
    const ext = extname(file);
    if (!HEADER_EXTENSIONS.has(ext)) { continue; }
    if (EXCLUDED_FILES.has(file.slice(ROOT.length + 1))) { continue; }
    const content = await readFile(file, 'utf8');
    const head = content.slice(0, 2000);
    checked += 1;
    const missing = REQUIRED.filter((needle) => !head.includes(needle));
    if (missing.length > 0) {
      violations.push({ file: file.slice(ROOT.length + 1), missing });
    }
  }

  if (violations.length > 0) {
    console.error(`[cig-pos] ${violations.length} archivo(s) sin cabecera legal completa:`);
    for (const v of violations) {
      console.error(`  ✗ ${v.file} — falta: ${v.missing.join(', ')}`);
    }
    process.exit(1);
  }
  console.log(`[cig-pos] Cabeceras legales OK (${checked} archivos verificados).`);
}

main().catch((error) => {
  console.error('[cig-pos] Error:', error);
  process.exit(1);
});
