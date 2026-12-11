import { error, json, serverError, uuidParam, type Params } from '@/lib/jeux/http';
import { requireGame } from '@/lib/jeux/leadership/device-auth';
import { resetRound } from '@/lib/jeux/leadership/play-store';

import { roundParam } from '../../round-param';

/** Jeu HAPPI Leadership : manche rejouée en entier après une interruption, ses événements précédents sont effacés. */
export async function DELETE(request: Request, context: Params<'id' | 'round'>) {
  try {
    const guard = await requireGame(request, await uuidParam(context, 'id'), 'upload');
    if (!guard.ok) return guard.response;
    const round = await roundParam(context);
    if (round === null) return error('Manche invalide.', 400);
    if (guard.game.status !== 'open') return error('Partie terminée.', 409);
    await resetRound(guard.db, guard.game.id, round);
    return json({ ok: true });
  } catch (cause) {
    return serverError('leadership reset round', cause);
  }
}
