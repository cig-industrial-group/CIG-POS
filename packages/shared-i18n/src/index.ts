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

export { I18nService } from './i18n-service.js';
export { UnsupportedLocaleError, MissingTranslationKeyError, assertDictionariesInSync, SUPPORTED_LOCALES } from './types.js';
export { es, en, dictionaries } from './dictionaries.js';
export type { Dictionary, LocaleDictionaries, MessageKey, SupportedLocale, TranslationParams } from './types.js';
