import { error, json, serverError, uuidParam, type Params } from '@/lib/jeux/http';
import { requireGame } from '@/lib/jeux/leadership/device-auth';
import { releaseSlot } from '@/lib/jeux/leadership/play-store';

import { slotParam } from './slot-param';

/** Jeu HAPPI Leadership (poste appairé) : libère une place (remplacement d'un joueur, annulation du QR). */
export async function DELETE(request: Request, context: Params<'id' | 'slot'>) {
  try {
    const guard = await requireGame(request, await uuidParam(context, 'id'), 'device');
    if (!guard.ok) return guard.response;
    const slot = await slotParam(context);
    if (!slot) return error('Place invalide.', 400);
    await releaseSlot(guard.db, guard.game.id, slot, Date.now());
    return json({ ok: true });
  } catch (cause) {
    return serverError('leadership release slot', cause);
  }
}
