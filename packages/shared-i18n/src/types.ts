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
 * Tipos base del motor de i18n bilingüe (ES/EN) estrictamente tipado.
 * El contrato exige que ambos diccionarios tengan EXACTAMENTE las mismas
 * claves; el compilador lo garantiza mediante `Record<MessageKey, string>`.
 */

/** Idiomas soportados por el sistema. */
export const SUPPORTED_LOCALES = ['es', 'en'] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export type MessageKey = string;

/** Firma de un diccionario completo para un idioma dado. */
export type Dictionary = Record<MessageKey, string>;

/** Mapa de idioma → diccionario. */
export type LocaleDictionaries = Readonly<Record<SupportedLocale, Dictionary>>;

/** Mensajes con parámetros de interpolación `{param}`. */
export type TranslationParams = Readonly<Record<string, string | number>>;

/** Error lanzado cuando se solicita un idioma no soportado. */
export class UnsupportedLocaleError extends Error {
  public constructor(locale: string) {
    super(`Unsupported locale: ${locale}`);
    this.name = 'UnsupportedLocaleError';
  }
}

/** Error lanzado cuando falta una clave en un diccionario. */
export class MissingTranslationKeyError extends Error {
  public constructor(key: string, locale: SupportedLocale) {
    super(`Missing translation key "${key}" for locale "${locale}"`);
    this.name = 'MissingTranslationKeyError';
  }
}

/** Verifica que dos diccionarios tengan exactamente las mismas claves. */
export function assertDictionariesInSync(
  base: Dictionary,
  other: Dictionary,
  otherLocale: SupportedLocale,
): void {
  const baseKeys = new Set(Object.keys(base));
  const otherKeys = new Set(Object.keys(other));
  for (const key of baseKeys) {
    if (!otherKeys.has(key)) {
      throw new MissingTranslationKeyError(key, otherLocale);
    }
  }
  for (const key of otherKeys) {
    if (!baseKeys.has(key)) {
      throw new MissingTranslationKeyError(key, otherLocale);
    }
  }
}
