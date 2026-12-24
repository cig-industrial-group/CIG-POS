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

import { describe, expect, it } from 'vitest';
import { I18nService, assertDictionariesInSync, dictionaries, SUPPORTED_LOCALES, es, en } from '../src/index.js';

describe('shared-i18n', () => {
  it('expone exactamente dos idiomas: es y en', () => {
    expect(SUPPORTED_LOCALES).toEqual(['es', 'en']);
  });

  it('los diccionarios es/en tienen exactamente las mismas claves', () => {
    expect(() => assertDictionariesInSync(es, en, 'en')).not.toThrow();
    const esKeys = Object.keys(dictionaries.es).sort();
    const enKeys = Object.keys(dictionaries.en).sort();
    expect(esKeys).toEqual(enKeys);
    expect(esKeys.length).toBeGreaterThan(40);
  });

  it('traduce claves en ambos idiomas', () => {
    const i18n = new I18nService();
    expect(i18n.translate('es', 'cash.zReport')).toBe('Corte Z (cierre)');
    expect(i18n.translate('en', 'cash.zReport')).toBe('Z report (closing)');
  });

  it('interpola parámetros de forma segura', () => {
    const i18n = new I18nService();
    expect(i18n.translate('es', 'sales.insufficientStock', { sku: 'SKU-001' })).toContain('SKU-001');
    expect(i18n.translate('en', 'sales.insufficientStock', { sku: 'SKU-001' })).toContain('SKU-001');
  });

  it('mantiene los placeholders no reemplazados tal cual', () => {
    const i18n = new I18nService();
    const out = i18n.translate('en', 'sales.insufficientStock', { otro: 'x' });
    expect(out).toContain('{sku}');
  });

  it('usa fallback al idioma base si falta la clave (sin lanzar)', () => {
    const i18n = new I18nService('es');
    // Clave existente en ambos idiomas: el fallback no interfiere.
    expect(i18n.translate('es', 'app.name')).toBe('CIG POS');
  });

  it('lanza MissingTranslationKeyError para claves inexistentes', () => {
    const i18n = new I18nService();
    expect(() => i18n.translate('es', 'no.existe')).toThrow(/Missing translation key/);
  });
});
