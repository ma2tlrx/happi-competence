import { connection } from 'next/server';

import { findPlayerByUser, newDrawGame, validateConfig, viewFor } from '@/lib/jeux/dessin/engine';
import { drawCreateSchema } from '@/lib/jeux/dessin/schemas';
import { error, json, limitPublic, purgeExpired, readBody, requireManager, requireViewer, serverError, serviceDb } from '@/lib/jeux/http';
import { getDrawGameByCode, getUndercoverGameByCode, insertDrawGame } from '@/lib/jeux/stores';
import { generateCode } from '@/lib/jeux/undercover-engine';
import { gameCodeSchema } from '@/lib/jeux/schemas';

/**
 * Animateur (formateur ou administrateur autorisé) : crée une partie de « Communication par dessin ».
 * L'animateur ne joue pas : il conduit la partie (salon, choix du communicant, manches, observation).
 */
export async function POST(request: Request) {
  const guard = await requireManager(request);
  if (!guard.ok) return guard.response;
  const body = await readBody(request, drawCreateSchema);
  if (!body.ok) return body.response;
  const config = validateConfig(body.data);
  if (!config.ok) return error('Configuration de partie invalide.', 400);

  try {
    await purgeExpired();
    const db = serviceDb();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const code = generateCode();
      // Le code doit aussi être libre côté Undercover : la page « Rejoindre » devine le jeu d'après le code.
      if (await getUndercoverGameByCode(db, code)) continue;
      const state = newDrawGame({ gameId: crypto.randomUUID(), code, hostId: crypto.randomUUID(), hostUserId: guard.manager.user.id, config: config.result, now: Date.now() });
      if (await insertDrawGame(db, guard.manager.user.id, state)) return json({ gameId: state.gameId, code: state.code });
    }
    return error('Aucun code de partie disponible. Réessayez.', 503);
  } catch (cause) {
    return serverError('dessin create', cause);
  }
}

/**
 * Joueur connecté : retrouve une partie de dessin en attente par son code (`?code=ABC234`). Limitée en débit par adresse IP ;
 * sans connexion : 401. 404 si aucune partie de dessin n'a ce code (la page « Rejoindre » essaie alors les autres jeux).
 */
export async function GET(request: Request) {
  await connection();
  const limited = await limitPublic('game_join');
  if (limited) return limited;
  const viewer = await requireViewer();
  if (!viewer.ok) return viewer.response;
  const parsed = gameCodeSchema.safeParse(new URL(request.url).searchParams.get('code') ?? '');
  if (!parsed.success) return error('Code de partie invalide.', 400);
  try {
    const state = await getDrawGameByCode(serviceDb(), parsed.data);
    if (!state) return error('Partie introuvable', 404);
    if (state.status !== 'lobby' && !findPlayerByUser(state, viewer.user.id)) return error('Partie déjà commencée', 409);
    return json({ game: viewFor(state, { kind: 'none' }), serverNow: Date.now() });
  } catch (cause) {
    return serverError('dessin by code', cause);
  }
}
