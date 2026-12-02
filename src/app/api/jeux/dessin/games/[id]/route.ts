import { connection } from 'next/server';

import { viewFor } from '@/lib/jeux/dessin/engine';
import { drawViewerKind, settleDraw } from '@/lib/jeux/dessin/server';
import { error, json, requireViewer, serverError, serviceDb, uuidParam, type Params } from '@/lib/jeux/http';
import { getDrawGame } from '@/lib/jeux/stores';

/**
 * État de la partie pour l'écran de CHAQUE rôle : l'animateur (avec les indicateurs), le communicant (avec l'image), les
 * dessinateurs (jamais l'image avant la révélation). Réservé aux comptes qui ont une place dans CETTE partie ou qui
 * l'animent, sinon 401 / 403 / 404. À la fin du temps (plus le délai de grâce), la manche passe à la révélation ici.
 */
export async function GET(_request: Request, context: Params<'id'>) {
  await connection();
  const id = await uuidParam(context, 'id');
  if (!id) return error('Partie introuvable', 404);
  const viewer = await requireViewer();
  if (!viewer.ok) return viewer.response;
  try {
    const game = await getDrawGame(serviceDb(), id);
    const kind = game ? drawViewerKind(viewer, game) : null;
    if (!game || !kind) return error('Partie introuvable', 404);
    const state = await settleDraw(id, game.state);
    return json({ game: viewFor(state, kind), serverNow: Date.now() });
  } catch (cause) {
    return serverError('dessin GET', cause);
  }
}
