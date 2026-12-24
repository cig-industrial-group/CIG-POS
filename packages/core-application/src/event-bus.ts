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
 * EventBus en memoria para pruebas y desarrollo local.
 * PRODUCCIÓN: la API registra un subscriber que persiste en PostgreSQL;
 * este bus nunca oculta errores — propaga las excepciones de los handlers.
 */

import type { CigDomainEvent } from '@cig-pos/core-domain';
import type { EventBus } from './ports.js';

export type EventHandler = (event: CigDomainEvent) => Promise<void>;

export class InMemoryEventBus implements EventBus {
  private readonly handlersByEvent: Map<string, EventHandler[]> = new Map();
  private readonly published: CigDomainEvent[] = [];

  /** Registra un handler para un tipo de evento. */
  public on(eventName: string, handler: EventHandler): void {
    const list = this.handlersByEvent.get(eventName) ?? [];
    list.push(handler);
    this.handlersByEvent.set(eventName, list);
  }

  public async publish(event: CigDomainEvent): Promise<void> {
    this.published.push(event);
    const handlers = this.handlersByEvent.get(event.eventName) ?? [];
    for (const handler of handlers) {
      // Sin catch silencioso: los errores del handler se propagan (regla #4).
      await handler(event);
    }
  }

  public async publishAll(events: readonly CigDomainEvent[]): Promise<void> {
    for (const event of events) {
      await this.publish(event);
    }
  }

  /** Eventos publicados (para aserciones en pruebas). */
  public allPublished(): readonly CigDomainEvent[] {
    return [...this.published];
  }

  public publishedOfType<T extends CigDomainEvent>(eventName: T['eventName']): T[] {
    return this.published.filter((e: CigDomainEvent): boolean => e.eventName === eventName) as T[];
  }
}

/** Reloj real del sistema. */
export class SystemClock {
  public now(): Date {
    return new Date();
  }

  public isoNow(): string {
    return new Date().toISOString();
  }
}

/** Generador de IDs con crypto (UUID v4). */
export class CryptoIdGenerator {
  public uuid(): string {
    return crypto.randomUUID();
  }
}
