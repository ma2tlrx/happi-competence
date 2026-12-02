import { findPlayerByUser, joinGame } from '@/lib/jeux/dessin/engine';
import { drawJoinSchema } from '@/lib/jeux/dessin/schemas';
import { notifyDraw, transitionDraw } from '@/lib/jeux/dessin/server';
import { error, json, limitPublic, readBody, requirePlayer, serverError, uuidParam, type Params } from '@/lib/jeux/http';

/**
 * Joueur connecté : rejoint la salle avec un pseudo. Participant (indicateurs conservés) ou animateur en mode essai
 * (`trial: true`, rien n'est conservé). Identité = session (aucun jeton). Un compte = une place : rejouer l'appel reprend
 * la même place, même une fois la partie commencée.
 */
export async function POST(request: Request, context: Params<'id'>) {
  const limited = await limitPublic('game_join');
  if (limited) return limited;
  const guard = await requirePlayer(request);
  if (!guard.ok) return guard.response;
  const { player } = guard;
  const id = await uuidParam(context, 'id');
  if (!id) return error('Partie introuvable', 404);
  const body = await readBody(request, drawJoinSchema);
  if (!body.ok) return body.response;
  if (body.data.trial !== player.trial) {
    return error(player.trial ? 'Les animateurs rejoignent une partie en mode essai : cochez « partie d’essai ».' : 'Le mode essai est réservé aux animateurs.', 403);
  }
  try {
    const outcome = await transitionDraw(id, (state) =>
      joinGame(state, { id: crypto.randomUUID(), nickname: body.data.nickname, userId: player.user.id, participantId: player.participantId, trial: player.trial, now: Date.now() }),
    );
    if (outcome.kind === 'response') return outcome.response;
    const seated = findPlayerByUser(outcome.state, player.user.id);
    if (!seated) return error('Impossible de rejoindre la partie.', 409);
    await notifyDraw(id);
    return json({ playerId: seated.id, nickname: seated.nickname, trial: seated.trial === true });
  } catch (cause) {
    return serverError('dessin join', cause);
  }
}
