import { error, json, readBody, serverError } from '@/lib/jeux/http';
import { requireDevice } from '@/lib/jeux/leadership/device-auth';
import { createGameSchema } from '@/lib/jeux/leadership/schemas';
import { createGame } from '@/lib/jeux/leadership/store';

/**
 * Jeu HAPPI Leadership (poste appairé) : crée une partie au nom de l'animateur qui a appairé le poste.
 * Le corps ne porte que le scénario et les versions ; l'animateur vient du jeton, jamais du corps.
 */
export async function POST(request: Request) {
  try {
    const guard = await requireDevice(request);
    if (!guard.ok) return guard.response;
    const body = await readBody(request, createGameSchema);
    if (!body.ok) return body.response;
    const game = await createGame(guard.db, { ownerId: guard.device.ownerId, deviceId: guard.device.id, ...body.data });
    if (!game) return error('Aucun code de partie disponible. Réessayez.', 503);
    return json(game, 201);
  } catch (cause) {
    return serverError('leadership create game', cause);
  }
}
