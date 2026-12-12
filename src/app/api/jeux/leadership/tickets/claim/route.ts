import { error, json, limitPublic, readBody, requirePlayer, serverError, serviceDb } from '@/lib/jeux/http';
import { claimTicket } from '@/lib/jeux/leadership/play-store';
import { claimSchema } from '@/lib/jeux/leadership/play-schemas';

/**
 * Joueur connecté à HAPPI (cookies, même origine) : rejoint la place d'une partie HAPPI Leadership avec le ticket du
 * QR code. L'identité vient de la session, jamais du corps. Participant : résultats conservés (hors bilan) ;
 * animateur : mode essai, aucun résultat.
 */
export async function POST(request: Request) {
  const limited = await limitPublic('game_join');
  if (limited) return limited;
  const guard = await requirePlayer(request);
  if (!guard.ok) return guard.response;
  const body = await readBody(request, claimSchema);
  if (!body.ok) return body.response;
  try {
    const outcome = await claimTicket(
      serviceDb(),
      { ticket: body.data.ticket, nickname: body.data.nickname, userId: guard.player.user.id, participantId: guard.player.participantId, trial: guard.player.trial },
      Date.now(),
    );
    if (outcome === 'joined') return json({ ok: true, trial: guard.player.trial });
    if (outcome === 'already_in_game') return error('Vous avez déjà une place dans cette partie.', 409);
    if (outcome === 'game_closed') return error('Cette partie est terminée.', 410);
    return error('QR code expiré ou déjà utilisé. Demandez un nouveau QR code sur le jeu.', 404);
  } catch (cause) {
    return serverError('leadership claim', cause);
  }
}
