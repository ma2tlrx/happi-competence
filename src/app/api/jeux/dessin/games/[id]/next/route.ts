import { nextRound, viewFor } from '@/lib/jeux/dessin/engine';
import { drawHost, notifyDraw, transitionDraw } from '@/lib/jeux/dessin/server';
import { json, serverError, type Params } from '@/lib/jeux/http';

/** Animateur : manche suivante (le communicant change) ou, après la dernière manche, fin de la partie. */
export async function POST(request: Request, context: Params<'id'>) {
  const host = await drawHost(request, context);
  if (!host.ok) return host.response;
  try {
    const outcome = await transitionDraw(host.gameId, (state) => nextRound(state, { now: Date.now(), rng: Math.random }));
    if (outcome.kind === 'response') return outcome.response;
    await notifyDraw(host.gameId);
    return json({ game: viewFor(outcome.state, { kind: 'host' }), serverNow: Date.now() });
  } catch (cause) {
    return serverError('dessin next', cause);
  }
}
