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

import { dictionaries } from './dictionaries.js';
import { MissingTranslationKeyError, SUPPORTED_LOCALES, UnsupportedLocaleError } from './types.js';
import type { Dictionary, SupportedLocale, TranslationParams } from './types.js';

/**
 * Servicio de traducción bilingüe estrictamente tipado.
 * No usa `any`; todas las claves se resuelven por contrato de diccionario.
 */
export class I18nService {
  private readonly fallbackLocale: SupportedLocale;

  public constructor(fallbackLocale: SupportedLocale = 'es') {
    this.fallbackLocale = fallbackLocale;
  }

  /** Traduce una clave al idioma dado, interpolando `{param}` de forma segura. */
  public translate(
    locale: SupportedLocale,
    key: string,
    params?: TranslationParams,
  ): string {
    const dict: Dictionary | undefined = dictionaries[locale];
    if (dict === undefined) {
      throw new UnsupportedLocaleError(locale);
    }
    const template: string | undefined = dict[key] ?? dictionaries[this.fallbackLocale][key];
    if (template === undefined) {
      throw new MissingTranslationKeyError(key, locale);
    }
    if (params === undefined) {
      return template;
    }
    return template.replace(/\{(\w+)\}/g, (match: string, paramName: string): string => {
      const value: string | number | undefined = params[paramName];
      return value === undefined ? match : String(value);
    });
  }

  /** Lista los idiomas soportados. */
  public static supportedLocales(): readonly SupportedLocale[] {
    return SUPPORTED_LOCALES;
  }
}

export { SUPPORTED_LOCALES } from './types.js';
export { UnsupportedLocaleError, MissingTranslationKeyError } from './types.js';
export { es, en } from './dictionaries.js';
export type { Dictionary, SupportedLocale, TranslationParams, MessageKey, LocaleDictionaries } from './types.js';
export { assertDictionariesInSync } from './types.js';
