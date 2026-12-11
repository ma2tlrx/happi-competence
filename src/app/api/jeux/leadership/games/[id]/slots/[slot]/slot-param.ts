import type { Params } from '@/lib/jeux/http';

/** Numéro de place 1 à 4 dans l'adresse, sinon `null`. */
export async function slotParam(context: Params<'id' | 'slot'>): Promise<number | null> {
  const value = (await context.params).slot;
  return /^[1-4]$/.test(value) ? Number(value) : null;
}
