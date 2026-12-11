import { json, readBody, serverError, uuidParam, type Params } from '@/lib/jeux/http';
import { requireGame } from '@/lib/jeux/leadership/device-auth';
import { observationsBatchSchema } from '@/lib/jeux/leadership/play-schemas';
import { participantRefs, storeObservations } from '@/lib/jeux/leadership/play-store';

/**
 * Jeu HAPPI Leadership : relevés de la grille de l'animateur. Seuls ceux qui portent sur un participant HAPPI de la
 * partie sont conservés (`stored` : leur nombre) ; un relevé renvoyé remplace le précédent (même observation_id).
 */
export async function POST(request: Request, context: Params<'id'>) {
  try {
    const guard = await requireGame(request, await uuidParam(context, 'id'), 'upload');
    if (!guard.ok) return guard.response;
    const body = await readBody(request, observationsBatchSchema);
    if (!body.ok) return body.response;
    const refs = await participantRefs(guard.db, guard.game.id);
    const linked = body.data.observations.flatMap((o) => {
      const participantId = refs.get(o.player_id);
      return participantId ? [{ ...o, participantId }] : [];
    });
    await storeObservations(guard.db, guard.game, linked);
    return json({ stored: linked.length });
  } catch (cause) {
    return serverError('leadership observations', cause);
  }
}
