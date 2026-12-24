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
 * Adaptador PostgreSQL del SetupTokenStore.
 * El instalador (deploy.sh) escribe el SHA-256 del SETUP_TOKEN con su fecha
 * de generación; este adaptador valida la expiración de 15 MINUTOS.
 */

import type { Kysely } from 'kysely';
import type { SetupTokenStore } from '@cig-pos/core-application';
import type { CigDatabase } from './schema.js';

export const SETUP_TOKEN_VALIDITY_MS = 15 * 60 * 1000;

export class PgSetupTokenStore implements SetupTokenStore {
  public readonly validityMs: number = SETUP_TOKEN_VALIDITY_MS;

  public constructor(private readonly db: Kysely<CigDatabase>) {}

  /**
   * Hash activo: existe, no consumido (setup_completed = FALSE) y NO expirado
   * (generado hace menos de 15 minutos). Null en cualquier otro caso.
   */
  public async activeTokenHash(): Promise<string | null> {
    const row = await this.db
      .selectFrom('setup_state')
      .selectAll()
      .where('id', '=', 1)
      .executeTakeFirst();
    if (row === undefined) { return null; }
    if (row.setup_completed) { return null; }
    if (row.setup_token_hash === null || row.setup_token_generated_at === null) { return null; }
    const generatedAt = new Date(row.setup_token_generated_at).getTime();
    const age = Date.now() - generatedAt;
    if (age < 0 || age > this.validityMs) { return null; }
    return row.setup_token_hash;
  }

  /** Marca el setup como completado: el token queda inservible para siempre. */
  public async consume(): Promise<void> {
    await this.db
      .updateTable('setup_state')
      .set({ setup_completed: true })
      .where('id', '=', 1)
      .execute();
  }
}

/** Adaptador del EventBus que persiste los eventos en domain_events (audit). */
export class PgEventStoreBus {
  public constructor(private readonly db: Kysely<CigDatabase>) {}

  public async persist(event: { eventName: string; aggregateId: string } & Record<string, unknown>): Promise<void> {
    await this.db
      .insertInto('domain_events')
      .values({
        event_name: event.eventName,
        aggregate_id: event.aggregateId,
        payload: event as unknown,
        occurred_at: new Date().toISOString(),
      })
      .execute();
  }
}
