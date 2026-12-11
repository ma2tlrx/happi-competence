import { json, readBody, serverError, uuidParam, type Params } from '@/lib/jeux/http';
import { requireGame } from '@/lib/jeux/leadership/device-auth';
import { eventsBatchSchema } from '@/lib/jeux/leadership/play-schemas';
import { storeEvents } from '@/lib/jeux/leadership/play-store';

/**
 * Jeu HAPPI Leadership : lot de 1 à 200 événements (jeton du poste ou jeton d'envoi de la partie). Idempotent :
 * renvoyer un lot ne duplique rien. `accepted` liste les event_id conservés : le jeu les retire de sa file.
 */
export async function POST(request: Request, context: Params<'id'>) {
  try {
    const guard = await requireGame(request, await uuidParam(context, 'id'), 'upload');
    if (!guard.ok) return guard.response;
    const body = await readBody(request, eventsBatchSchema);
    if (!body.ok) return body.response;
    return json({ accepted: await storeEvents(guard.db, guard.game.id, body.data.events) });
  } catch (cause) {
    return serverError('leadership events', cause);
  }
}
