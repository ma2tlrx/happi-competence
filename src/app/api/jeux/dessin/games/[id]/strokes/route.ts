import { finishRound, findPlayerByUser, saveStrokes } from '@/lib/jeux/dessin/engine';
import { drawStrokesSchema } from '@/lib/jeux/dessin/schemas';
import { notifyDraw, persistRoundKpis, transitionDraw } from '@/lib/jeux/dessin/server';
import { error, json, limitPublic, readBody, requirePlayer, serverError, serviceDb, uuidParam, type Params } from '@/lib/jeux/http';
import { getDrawGame } from '@/lib/jeux/stores';

/**
 * Dessinateur : sauvegarde ses traits (régulièrement, puis `final: true` à la fin). Les traits sont nettoyés par le serveur
 * (couleurs de CE joueur seulement, coordonnées bornées, volumes limités). Quand tous les dessinateurs ont envoyé leur dessin
 * final, la manche passe à la révélation.
 */
export async function POST(request: Request, context: Params<'id'>) {
  const limited = await limitPublic('game_play');
  if (limited) return limited;
  const guard = await requirePlayer(request);
  if (!guard.ok) return guard.response;
  const id = await uuidParam(context, 'id');
  if (!id) return error('Partie introuvable', 404);
  const body = await readBody(request, drawStrokesSchema);
  if (!body.ok) return body.response;
  try {
    const game = await getDrawGame(serviceDb(), id);
    const seated = game ? findPlayerByUser(game.state, guard.player.user.id) : undefined;
    if (!game || !seated) return error('Partie introuvable', 404);
    const saved = await transitionDraw(id, (state) => saveStrokes(state, { playerId: seated.id, strokes: body.data.strokes, stats: body.data.stats, final: body.data.final, now: Date.now() }));
    if (saved.kind === 'response') return saved.response;
    let state = saved.state;
    if (body.data.final) {
      const finished = await transitionDraw(id, (current) => finishRound(current, { by: 'all', now: Date.now() }));
      // « Pas encore » : d'autres dessinateurs dessinent toujours (cas normal, pas une erreur).
      if (finished.kind === 'ok') {
        state = finished.state;
        await persistRoundKpis(state);
      }
      await notifyDraw(id);
    }
    return json({ ok: true, status: state.status });
  } catch (cause) {
    return serverError('dessin strokes', cause);
  }
}
