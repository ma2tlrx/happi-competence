import { error, json, readBody, serverError, uuidParam, type Params } from '@/lib/jeux/http';
import { requireGame } from '@/lib/jeux/leadership/device-auth';
import { reportSchema } from '@/lib/jeux/leadership/play-schemas';
import { participantRefs, storeReport } from '@/lib/jeux/leadership/play-store';

import { roundParam } from '../../round-param';

/**
 * Jeu HAPPI Leadership : indicateurs d'une manche (rapport versionné). Conservés seulement si le Chef de la manche
 * est un participant HAPPI de cette partie (`stored: true`) ; invité ou animateur en essai : rien n'est conservé.
 * Renvoyer le même rapport (même version) le remplace : l'envoi est idempotent.
 */
export async function PUT(request: Request, context: Params<'id' | 'round'>) {
  try {
    const guard = await requireGame(request, await uuidParam(context, 'id'), 'upload');
    if (!guard.ok) return guard.response;
    const round = await roundParam(context);
    if (round === null) return error('Manche invalide.', 400);
    const body = await readBody(request, reportSchema);
    if (!body.ok) return body.response;
    const report = body.data.report;
    if (report.round_index !== round) return error('Manche invalide.', 400);
    const participantId = (await participantRefs(guard.db, guard.game.id)).get(report.leader_player_id);
    if (!participantId) return json({ stored: false });
    await storeReport(guard.db, guard.game.id, participantId, report);
    return json({ stored: true });
  } catch (cause) {
    return serverError('leadership results', cause);
  }
}
