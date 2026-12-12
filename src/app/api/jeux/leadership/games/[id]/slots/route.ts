import { json, serverError, uuidParam, type Params } from '@/lib/jeux/http';
import { requireGame } from '@/lib/jeux/leadership/device-auth';
import { listSlots } from '@/lib/jeux/leadership/play-store';

/**
 * Jeu HAPPI Leadership (poste appairé) : état des places, interrogé toutes les 2 s pendant que les joueurs scannent.
 * Ne renvoie jamais d'identité : player_ref propre à la partie, pseudo choisi par le joueur, statut.
 */
export async function GET(request: Request, context: Params<'id'>) {
  try {
    const guard = await requireGame(request, await uuidParam(context, 'id'), 'device');
    if (!guard.ok) return guard.response;
    return json({ slots: await listSlots(guard.db, guard.game.id, Date.now()) });
  } catch (cause) {
    return serverError('leadership slots', cause);
  }
}
