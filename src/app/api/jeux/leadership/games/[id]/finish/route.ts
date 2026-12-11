import { json, readBody, serverError, uuidParam, type Params } from '@/lib/jeux/http';
import { requireGame } from '@/lib/jeux/leadership/device-auth';
import { finishSchema } from '@/lib/jeux/leadership/play-schemas';
import { countEvents } from '@/lib/jeux/leadership/play-store';

/**
 * Jeu HAPPI Leadership : clôture de la partie, avec le nombre d'événements que le jeu a enregistrés. Le serveur
 * renvoie le nombre reçu ; tant qu'il en manque (`complete: false`), le jeu continue d'envoyer sa file. Rappeler la
 * route est sans danger. Les places sont fermées : aucun nouveau joueur ne peut rejoindre.
 */
export async function POST(request: Request, context: Params<'id'>) {
  try {
    const guard = await requireGame(request, await uuidParam(context, 'id'), 'upload');
    if (!guard.ok) return guard.response;
    const body = await readBody(request, finishSchema);
    if (!body.ok) return body.response;
    const now = new Date().toISOString();
    const { error } = await guard.db
      .from('game_leadership_games')
      .update({ status: 'finished', finished_at: guard.game.status === 'open' ? now : undefined, announced_events: body.data.eventCount })
      .eq('id', guard.game.id);
    if (error) throw error;
    await guard.db.from('game_leadership_players').update({ ticket_hash: null, released_at: now }).eq('game_id', guard.game.id).is('claimed_at', null).is('released_at', null);
    const received = await countEvents(guard.db, guard.game.id);
    return json({ received, announced: body.data.eventCount, complete: received >= body.data.eventCount });
  } catch (cause) {
    return serverError('leadership finish', cause);
  }
}
