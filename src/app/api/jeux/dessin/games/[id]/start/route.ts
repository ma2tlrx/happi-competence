import { startGame, viewFor } from '@/lib/jeux/dessin/engine';
import { drawStartSchema } from '@/lib/jeux/dessin/schemas';
import { drawHost, notifyDraw, transitionDraw } from '@/lib/jeux/dessin/server';
import { json, readBody, serverError, type Params } from '@/lib/jeux/http';

/** Animateur : lance la première manche en choisissant le communicant (le rôle tourne ensuite à chaque manche). */
export async function POST(request: Request, context: Params<'id'>) {
  const host = await drawHost(request, context);
  if (!host.ok) return host.response;
  const body = await readBody(request, drawStartSchema);
  if (!body.ok) return body.response;
  try {
    const outcome = await transitionDraw(host.gameId, (state) => startGame(state, { communicatorId: body.data.communicatorId, now: Date.now(), rng: Math.random }));
    if (outcome.kind === 'response') return outcome.response;
    await notifyDraw(host.gameId);
    return json({ game: viewFor(outcome.state, { kind: 'host' }), serverNow: Date.now() });
  } catch (cause) {
    return serverError('dessin start', cause);
  }
}
