import type { Params } from '@/lib/jeux/http';

/** Indice de manche 0 à 19 dans l'adresse, sinon `null`. */
export async function roundParam(context: Params<'id' | 'round'>): Promise<number | null> {
  const value = (await context.params).round;
  return /^(1?[0-9])$/.test(value) ? Number(value) : null;
}
