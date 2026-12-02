import { drawObservationSchema } from '@/lib/jeux/dessin/schemas';
import { isBehaviorFor, NOTE_MAX } from '@/lib/jeux/dessin/observation';
import { drawHost, observedRoleOf } from '@/lib/jeux/dessin/server';
import { imageById } from '@/lib/jeux/dessin/images';
import { error, json, readBody, serverError, serviceDb, type Params } from '@/lib/jeux/http';

/**
 * Animateur : relève un comportement sur un joueur pendant la partie (point fort ou point à travailler, note libre).
 * Aide à l'observation uniquement : aucun score. Réservé aux joueurs rattachés à une fiche participant (pas aux essais).
 */
export async function POST(request: Request, context: Params<'id'>) {
  const host = await drawHost(request, context);
  if (!host.ok) return host.response;
  const body = await readBody(request, drawObservationSchema);
  if (!body.ok) return body.response;
  const { state } = host;
  const round = state.round;
  const player = state.players[body.data.playerId];
  if (!round || state.status === 'lobby' || state.status === 'game_over') return error('Aucune manche en cours.', 409);
  if (!player) return error('Joueur inconnu dans cette partie.', 404);
  if (player.trial || !player.participantId) return error('Ce joueur est en mode essai : aucune observation n’est conservée.', 409);
  const role = observedRoleOf(state, player.id);
  if (!role) return error('Ce joueur ne participe pas à la manche.', 409);
  if (!isBehaviorFor(role, body.data.behavior)) return error('Ce comportement ne s’applique pas à ce rôle.', 400);
  try {
    const { data, error: insertError } = await serviceDb()
      .from('game_draw_observations')
      .insert({
        game_ref: state.gameId,
        round_number: round.number,
        participant_id: player.participantId,
        recorded_by: host.manager.user.id,
        kind: 'behavior',
        role,
        behavior: body.data.behavior,
        tone: body.data.tone,
        note: body.data.note ? body.data.note.slice(0, NOTE_MAX) : null,
        image_ref: imageById(round.imageId)?.id ?? null,
        difficulty: state.config.difficulty,
        question_mode: state.config.questionMode,
      })
      .select('id, created_at')
      .single();
    if (insertError) throw insertError;
    return json({ id: data.id, playerId: player.id, round: round.number, behavior: body.data.behavior, tone: body.data.tone, note: body.data.note ?? null, createdAt: data.created_at }, 201);
  } catch (cause) {
    return serverError('dessin observation', cause);
  }
}

/** Animateur : les comportements relevés dans cette partie (les siens ; l'administrateur voit tout). */
export async function GET(request: Request, context: Params<'id'>) {
  const host = await drawHost(request, context);
  if (!host.ok) return host.response;
  try {
    let query = serviceDb()
      .from('game_draw_observations')
      .select('id, participant_id, round_number, behavior, tone, note, created_at')
      .eq('game_ref', host.gameId)
      .eq('kind', 'behavior')
      .order('created_at', { ascending: true });
    if (host.manager.user.role !== 'admin') query = query.eq('recorded_by', host.manager.user.id);
    const { data, error: readError } = await query;
    if (readError) throw readError;
    const byParticipant = new Map(Object.values(host.state.players).map((player) => [player.participantId, player.id] as const));
    return json({
      observations: (data ?? []).map((row) => ({
        id: row.id, playerId: byParticipant.get(row.participant_id) ?? null, round: row.round_number, behavior: row.behavior, tone: row.tone, note: row.note, createdAt: row.created_at,
      })),
    });
  } catch (cause) {
    return serverError('dessin observations GET', cause);
  }
}
