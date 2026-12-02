import { drawHost } from '@/lib/jeux/dessin/server';
import { error, json, serverError, serviceDb, uuidParam, type Params } from '@/lib/jeux/http';

/** Animateur : retire un comportement qu'il a relevé par erreur. */
export async function DELETE(request: Request, context: Params<'id' | 'observationId'>) {
  const host = await drawHost(request, context as Params<'id'>);
  if (!host.ok) return host.response;
  const observationId = await uuidParam(context, 'observationId');
  if (!observationId) return error('Observation introuvable', 404);
  try {
    let query = serviceDb().from('game_draw_observations').delete().eq('id', observationId).eq('game_ref', host.gameId).eq('kind', 'behavior');
    if (host.manager.user.role !== 'admin') query = query.eq('recorded_by', host.manager.user.id);
    const { data, error: deleteError } = await query.select('id');
    if (deleteError) throw deleteError;
    return (data?.length ?? 0) > 0 ? json({ ok: true }) : error('Observation introuvable', 404);
  } catch (cause) {
    return serverError('dessin observation DELETE', cause);
  }
}
