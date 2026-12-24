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
 * PRUEBA AUTOMATIZADA DE CABECERAS LEGALES.
 * El NOTICE exige: "El proyecto incluye pruebas automatizadas que fallan la
 * ejecución si algún archivo fuente carece de la cabecera de derechos de autor."
 */

import { describe, expect, it } from 'vitest';
import { readdir, readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const ROOT = join(process.cwd());
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage', '.vitest']);
/** Lockfiles y artefactos generados: no son archivos fuente editables. */
const EXCLUDED_FILES = new Set(['package-lock.json']);
const HEADER_EXTENSIONS = new Set(['.ts', '.js', '.mjs', '.sh', '.prisma', '.sql', '.json']);

const REQUIRED = [
  'LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS',
  'Emmanuel Caballero De La Rosa',
  'Tijuana, Baja California, México',
  'caballeroemmanuel966@gmail.com',
  'emmanuel@emmanuel-mx.com',
];

async function* walk(dir: string): AsyncGenerator<string> {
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

describe('Cabecera legal obligatoria en todo archivo fuente', () => {
  it('todos los archivos .ts/.js/.mjs/.sh/.prisma/.sql/.json la contienen', async () => {
    const violations: string[] = [];
    let checked = 0;
    for await (const file of walk(ROOT)) {
      if (!HEADER_EXTENSIONS.has(extname(file))) { continue; }
      if (EXCLUDED_FILES.has(file.slice(ROOT.length + 1))) { continue; }
      const content = await readFile(file, 'utf8');
      const head = content.slice(0, 2000);
      checked += 1;
      const missing = REQUIRED.filter((needle: string): boolean => !head.includes(needle));
      if (missing.length > 0) {
        violations.push(`${file.slice(ROOT.length + 1)} (falta: ${missing.join(', ')})`);
      }
    }
    expect(checked, 'debe haber archivos verificados').toBeGreaterThan(50);
    expect(violations, `Archivos sin cabecera legal:\n${violations.join('\n')}`).toEqual([]);
  }, 120_000);

  it('LICENSE.md y NOTICE existen en la raíz con el texto del titular', async () => {
    const license = await readFile(join(ROOT, 'LICENSE.md'), 'utf8');
    expect(license).toContain('LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS');
    expect(license).toContain('Emmanuel Caballero De La Rosa');
    const notice = await readFile(join(ROOT, 'NOTICE'), 'utf8');
    expect(notice).toContain('Emmanuel Caballero De La Rosa');
    expect(notice).toContain('Tijuana, Baja California, México');
  });
});
