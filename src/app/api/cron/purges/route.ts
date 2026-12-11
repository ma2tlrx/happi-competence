import { NextResponse } from 'next/server';

import { isAuthorizedCron } from '@/lib/email/cron-auth';
import { serviceDb } from '@/lib/jeux/http';

const NO_STORE = { 'cache-control': 'no-store' };

/**
 * Tâche planifiée quotidienne (vercel.json → crons) : purges de conservation du jeu HAPPI Leadership.
 * - parties de plus de 24 mois (durée proposée, à valider) avec leurs places, événements, indicateurs et relevés
 *   (cascade) : `purge_old_game_leadership()`, durée par défaut de la fonction ;
 * - postes jamais approuvés, jetons expirés ou révoqués : `purge_expired_leadership_devices()`.
 * Les autres purges de 24 mois (Quiz, Undercover, dessin) restent à planifier sur décision du propriétaire.
 * Protégée par CRON_SECRET : Vercel l'envoie dans « Authorization: Bearer … ».
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 401, headers: NO_STORE });
  }
  const db = serviceDb();
  const games = await db.rpc('purge_old_game_leadership');
  const devices = await db.rpc('purge_expired_leadership_devices');
  const failed = games.error || devices.error;
  if (failed) {
    // Pas de détail de la base dans la réponse : le journal du serveur garde l'erreur.
    console.error('[cron/purges] purge impossible', failed);
    return NextResponse.json({ ok: false }, { status: 500, headers: NO_STORE });
  }
  // Comptes uniquement : aucune donnée personnelle dans la réponse ou les journaux.
  return NextResponse.json({ ok: true, leadership: { games: games.data, devices: devices.data } }, { headers: NO_STORE });
}
