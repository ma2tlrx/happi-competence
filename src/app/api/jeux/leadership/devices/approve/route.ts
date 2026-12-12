import { error, json, readBody, requireManager, serverError, serviceDb } from '@/lib/jeux/http';
import { canApprove } from '@/lib/jeux/leadership/pairing';
import { approveSchema } from '@/lib/jeux/leadership/schemas';
import { approvePairing, DEVICE_COLUMNS } from '@/lib/jeux/leadership/store';
import { rateLimit, requestIp } from '@/lib/security/rate-limit';

/**
 * Animateur (formateur ou administrateur `games.manage`, connecté sur son téléphone) : approuve le code affiché par
 * le jeu. Le poste agira ensuite en son nom (création de parties) jusqu'à l'expiration du jeton (12 h).
 */
export async function POST(request: Request) {
  const guard = await requireManager(request);
  if (!guard.ok) return guard.response;
  const limited = await rateLimit('game_leadership_device', { ip: await requestIp() });
  if (limited) return error(limited, 429);
  const body = await readBody(request, approveSchema);
  if (!body.ok) return body.response;
  try {
    const db = serviceDb();
    const { data: row, error: readError } = await db
      .from('game_leadership_devices')
      .select(DEVICE_COLUMNS)
      .eq('user_code', body.data.userCode)
      .maybeSingle();
    if (readError) throw readError;
    const now = Date.now();
    if (!row || !canApprove(row, now)) return error('Code inconnu ou expiré. Relancez l’appairage depuis le jeu.', 404);
    if (!(await approvePairing(db, row.id, guard.manager.user.id, now))) {
      return error('Code inconnu ou expiré. Relancez l’appairage depuis le jeu.', 404);
    }
    return json({ ok: true });
  } catch (cause) {
    return serverError('leadership approve', cause);
  }
}
