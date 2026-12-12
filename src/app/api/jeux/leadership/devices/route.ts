import { connection } from 'next/server';

import { error, json, serverError, serviceDb } from '@/lib/jeux/http';
import { formatUserCode, PAIRING_POLL_SECONDS, PAIRING_TTL_MS } from '@/lib/jeux/leadership/pairing';
import { createPairing, purgeExpiredDevices } from '@/lib/jeux/leadership/store';
import { publicOrigin } from '@/lib/security/public-origin';
import { rateLimit, requestIp } from '@/lib/security/rate-limit';

/**
 * Jeu HAPPI Leadership (PC d'atelier, sans compte) : demande d'appairage. Renvoie un secret d'appairage, que le jeu
 * garde pour lui, et un code court à faire approuver par un animateur sur `verificationUrl` (QR code affiché par le
 * jeu). Limitée en débit par adresse IP ; rien n'est lié à une personne tant que l'animateur n'a pas approuvé.
 */
export async function POST(request: Request) {
  await connection();
  const limited = await rateLimit('game_leadership_device', { ip: await requestIp() });
  if (limited) return error(limited, 429);
  try {
    const db = serviceDb();
    await purgeExpiredDevices(db);
    const pairing = await createPairing(db, Date.now());
    if (!pairing) return error('Aucun code d’appairage disponible. Réessayez.', 503);
    const userCode = formatUserCode(pairing.userCode);
    const origin = publicOrigin(request.headers, new URL(request.url).origin);
    return json(
      {
        deviceCode: pairing.deviceCode,
        userCode,
        verificationUrl: `${origin}/jeux/leadership/appairer?code=${userCode}`,
        expiresIn: PAIRING_TTL_MS / 1000,
        interval: PAIRING_POLL_SECONDS,
      },
      201,
    );
  } catch (cause) {
    return serverError('leadership pairing', cause);
  }
}
