import { error, json, serverError, uuidParam, type Params } from '@/lib/jeux/http';
import { requireGame } from '@/lib/jeux/leadership/device-auth';
import { createTicket } from '@/lib/jeux/leadership/play-store';
import { publicOrigin } from '@/lib/security/public-origin';

import { slotParam } from '../slot-param';

/**
 * Jeu HAPPI Leadership (poste appairé) : ticket d'une place « Se connecter avec HAPPI ». Le jeu affiche le QR de
 * `joinUrl` ; le ticket est à usage unique, valable 10 min, lié à cette partie et à cette place.
 */
export async function POST(request: Request, context: Params<'id' | 'slot'>) {
  try {
    const guard = await requireGame(request, await uuidParam(context, 'id'), 'device');
    if (!guard.ok) return guard.response;
    if (guard.game.status !== 'open') return error('Partie terminée.', 409);
    const slot = await slotParam(context);
    if (!slot) return error('Place invalide.', 400);
    const ticket = await createTicket(guard.db, guard.game.id, slot, Date.now());
    if (!ticket) return error('Place occupée. Réessayez.', 409);
    const origin = publicOrigin(request.headers, new URL(request.url).origin);
    return json({ ticket: ticket.ticket, joinUrl: `${origin}/jouer/leadership?t=${ticket.ticket}`, expiresAt: ticket.expiresAt }, 201);
  } catch (cause) {
    return serverError('leadership ticket', cause);
  }
}
