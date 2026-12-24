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
 * Comparación de tokens resistente a ataques de tiempo.
 * REGLA DE LA ESPECIFICACIÓN: el SETUP_TOKEN debe validarse con timingSafeEqual.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

/** Hash SHA-256 hex de un token (para almacenar sin exponer el valor). */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Compara dos strings hexadecimales de la MISMA longitud esperada con
 * timingSafeEqual. Si las longitudes difieren, se compara contra un dummy
 * de la misma longitud para mantener el tiempo constante y luego devuelve false.
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Comparación dummy de longitud igual a bufB para no filtrar la longitud.
    const dummy = Buffer.alloc(bufB.length, 0);
    timingSafeEqual(dummy, bufB);
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Comparación timing-safe genérica de strings (longitud fija recomendada).
 */
export function safeEqualStrings(a: string, b: string): boolean {
  return timingSafeEqualHex(a, b);
}
