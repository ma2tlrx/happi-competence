import { assignAndStart, findPlayerByUser, viewFor } from '@/lib/jeux/dessin/engine';
import { drawAssignSchema } from '@/lib/jeux/dessin/schemas';
import { drawHost, drawRefusal, notifyDraw, transitionDraw } from '@/lib/jeux/dessin/server';
import { error, json, limitPublic, readBody, requirePlayer, serverError, serviceDb, uuidParam, type Params } from '@/lib/jeux/http';
import { getDrawGame } from '@/lib/jeux/stores';

/**
 * Le COMMUNICANT répartit les couleurs entre les dessinateurs et lance le dessin (le chronomètre démarre ici).
 * Secours : l'animateur peut envoyer `{ auto: true }` pour appliquer la répartition automatique.
 */
export async function POST(request: Request, context: Params<'id'>) {
  const body = await readBody(request, drawAssignSchema, { optional: true });
  if (!body.ok) return body.response;
  try {
    if (body.data.auto) {
      const host = await drawHost(request, context);
      if (!host.ok) return host.response;
      const outcome = await transitionDraw(host.gameId, (state) => assignAndStart(state, { by: 'host', now: Date.now() }));
      if (outcome.kind === 'response') return outcome.response;
      await notifyDraw(host.gameId);
      return json({ game: viewFor(outcome.state, { kind: 'host' }), serverNow: Date.now() });
    }
    const limited = await limitPublic('game_play');
    if (limited) return limited;
    const guard = await requirePlayer(request);
    if (!guard.ok) return guard.response;
    const id = await uuidParam(context, 'id');
    if (!id) return error('Partie introuvable', 404);
    const game = await getDrawGame(serviceDb(), id);
    const seated = game ? findPlayerByUser(game.state, guard.player.user.id) : undefined;
    if (!game || !seated) return error('Partie introuvable', 404);
    if (!body.data.assignment) return drawRefusal('bad_assignment');
    const outcome = await transitionDraw(id, (state) =>
      assignAndStart(state, { by: 'communicant', playerId: seated.id, assignment: body.data.assignment, reassignments: body.data.reassignments, now: Date.now() }),
    );
    if (outcome.kind === 'response') return outcome.response;
    await notifyDraw(id);
    return json({ game: viewFor(outcome.state, { kind: 'player', playerId: seated.id }), serverNow: Date.now() });
  } catch (cause) {
    return serverError('dessin assign', cause);
  }
}
