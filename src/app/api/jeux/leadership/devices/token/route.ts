import { connection } from 'next/server';

import { error, json, readBody, serverError, serviceDb } from '@/lib/jeux/http';
import { pairingStatus, secretHash } from '@/lib/jeux/leadership/pairing';
import { tokenSchema } from '@/lib/jeux/leadership/schemas';
import { DEVICE_COLUMNS, issueToken } from '@/lib/jeux/leadership/store';
import { rateLimit, requestIp } from '@/lib/security/rate-limit';

/**
 * Jeu HAPPI Leadership : échange du secret d'appairage contre le jeton d'appareil, une fois l'appairage approuvé.
 * Le jeu appelle cette route toutes les `interval` secondes :
 *  - 202 `{ status: 'pending' }` : l'animateur n'a pas encore approuvé ;
 *  - 200 `{ token, expiresAt }` : jeton délivré (une seule fois) ;
 *  - 410 `{ status }` : demande expirée, révoquée ou jeton déjà délivré (recommencer l'appairage).
 */
export async function POST(request: Request) {
  await connection();
  const limited = await rateLimit('game_leadership_device', { ip: await requestIp() });
  if (limited) return error(limited, 429);
  const body = await readBody(request, tokenSchema);
  if (!body.ok) return body.response;
  try {
    const db = serviceDb();
    const { data: row, error: readError } = await db
      .from('game_leadership_devices')
      .select(DEVICE_COLUMNS)
      .eq('device_code_hash', secretHash(body.data.deviceCode))
      .maybeSingle();
    if (readError) throw readError;
    if (!row) return error('Demande d’appairage inconnue.', 404);
    const now = Date.now();
    const status = pairingStatus(row, now);
    if (status === 'pending') return json({ status }, 202);
    if (status !== 'approved') return json({ status }, 410);
    const issued = await issueToken(db, row.id, now);
    if (!issued) return json({ status: 'issued' }, 410);
    return json({ token: issued.token, expiresAt: issued.expiresAt });
  } catch (cause) {
    return serverError('leadership token', cause);
  }
}
