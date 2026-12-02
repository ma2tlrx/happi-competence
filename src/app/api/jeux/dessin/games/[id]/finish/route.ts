import { finishRound, viewFor } from '@/lib/jeux/dessin/engine';
import { drawHost, notifyDraw, persistRoundKpis, transitionDraw } from '@/lib/jeux/dessin/server';
import { json, serverError, type Params } from '@/lib/jeux/http';

/** Animateur : termine le dessin de la manche et passe à la révélation (à tout moment). */
export async function POST(request: Request, context: Params<'id'>) {
  const host = await drawHost(request, context);
  if (!host.ok) return host.response;
  try {
    const outcome = await transitionDraw(host.gameId, (state) => finishRound(state, { by: 'host', now: Date.now() }));
    if (outcome.kind === 'response') return outcome.response;
    await persistRoundKpis(outcome.state);
    await notifyDraw(host.gameId);
    return json({ game: viewFor(outcome.state, { kind: 'host' }), serverNow: Date.now() });
  } catch (cause) {
    return serverError('dessin finish', cause);
  }
}
