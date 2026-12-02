import 'server-only';

import type { NextResponse } from 'next/server';

import type { Json } from '@/lib/supabase/database.types';

import type { Db } from '../data';
import { GameDataError } from '../data';
import { dessinChannel, broadcast } from '../broadcast';
import { BUSY, type Viewer } from '../routes';
import { error, owned, requireManager, serviceDb, uuidParam, type Manager, type Params } from '../http';
import type { EngineResult } from '../result';
import { getDrawGame, mutateDraw } from '../stores';
import { finishRound, findPlayerByUser, isGraceOver, roundKpis, type DrawRefusal, type DrawState } from './engine';
import { imageById } from './images';
import { isBehaviorFor, type ObservedRole } from './observation';
import type { PlayerKpis } from './stats';

/** Motifs de refus du moteur de dessin → statut HTTP et message (français). */
const REFUSALS: Record<DrawRefusal, { status: number; message: string }> = {
  bad_config: { status: 400, message: 'Configuration de partie invalide.' },
  not_lobby: { status: 409, message: 'La partie a déjà commencé.' },
  full: { status: 409, message: 'La salle est complète.' },
  nickname_taken: { status: 409, message: 'Ce pseudo est déjà pris.' },
  nickname_invalid: { status: 400, message: 'Pseudo invalide (2 à 20 caractères).' },
  not_enough_players: { status: 400, message: 'Il faut au moins 2 joueurs pour commencer.' },
  unknown_player: { status: 403, message: 'Joueur inconnu dans cette partie.' },
  not_drawing: { status: 409, message: 'Le dessin n’est pas en cours.' },
  not_reveal: { status: 409, message: 'La manche n’est pas terminée.' },
  not_a_drawer: { status: 403, message: 'Seuls les dessinateurs peuvent dessiner.' },
  too_late: { status: 409, message: 'Le temps est écoulé.' },
  too_early: { status: 409, message: 'Pas encore possible : la manche n’est pas terminée.' },
  no_image: { status: 500, message: 'Aucune image disponible pour cette configuration.' },
  game_over: { status: 410, message: 'Cette partie est terminée.' },
  not_assigning: { status: 409, message: 'Les couleurs ne sont pas à répartir pour l’instant.' },
  not_communicator: { status: 403, message: 'Seul le communicant répartit les couleurs.' },
  bad_assignment: { status: 400, message: 'Répartition invalide : chaque dessinateur a au moins une couleur, chaque couleur est donnée une seule fois.' },
};

export function drawRefusal(code: string): NextResponse {
  const refusal = REFUSALS[code as DrawRefusal] ?? { status: 400, message: 'Action impossible.' };
  return error(refusal.message, refusal.status);
}

type Outcome<R> = { kind: 'ok'; state: DrawState; result: R } | { kind: 'response'; response: NextResponse };

/**
 * Applique une transition du moteur à l'état vivant (verrou optimiste) : le moteur renvoie le NOUVEL état, qui est écrit puis
 * renvoyé ; refus, absence et conflit deviennent des réponses HTTP (français).
 */
export async function transitionDraw(gameId: string, run: (state: DrawState) => EngineResult<DrawState, string>): Promise<Outcome<DrawState>> {
  const outcome = await mutateDraw<DrawState, string>(serviceDb(), gameId, (state) => {
    const result = run(state);
    return result.ok ? { state: result.result, result: result.result } : { reject: result.code };
  });
  if (outcome.kind === 'missing') return { kind: 'response', response: error('Partie introuvable', 404) };
  if (outcome.kind === 'conflict') return { kind: 'response', response: BUSY() };
  if (outcome.kind === 'rejected') return { kind: 'response', response: drawRefusal(outcome.reason) };
  return { kind: 'ok', state: outcome.state, result: outcome.result };
}

/** Contexte d'une route d'animation : animateur autorisé, propriétaire de la partie (ou administrateur). */
export async function drawHost(request: Request, context: Params<'id'>): Promise<{ ok: true; manager: Manager; gameId: string; state: DrawState } | { ok: false; response: NextResponse }> {
  const guard = await requireManager(request);
  if (!guard.ok) return guard;
  const gameId = await uuidParam(context, 'id');
  const game = gameId ? await getDrawGame(serviceDb(), gameId) : null;
  if (!gameId || !game || !owned(guard.manager, game.ownerId)) return { ok: false, response: error('Partie introuvable', 404) };
  return { ok: true, manager: guard.manager, gameId, state: game.state };
}

/** Lecture d'une partie : joueur de CETTE partie, ou animateur propriétaire / administrateur. Sinon 404. */
export function drawViewerKind(viewer: Viewer, game: { state: DrawState; ownerId: string }): { kind: 'host' } | { kind: 'player'; playerId: string } | null {
  if (viewer.manager && (viewer.user.role === 'admin' || game.ownerId === viewer.user.id)) return { kind: 'host' };
  const seated = findPlayerByUser(game.state, viewer.user.id);
  return seated ? { kind: 'player', playerId: seated.id } : null;
}

export async function notifyDraw(gameId: string, event = 'changed'): Promise<void> {
  await broadcast(dessinChannel(gameId), event, {});
}

/**
 * Fin du temps : passe à la révélation une fois le temps et le délai de grâce écoulés (appelé à chaque lecture de
 * l'état, sans effet si rien n'est à faire). Renvoie l'état à jour.
 */
export async function settleDraw(gameId: string, state: DrawState): Promise<DrawState> {
  if (state.status !== 'drawing' || !isGraceOver(state, Date.now())) return state;
  const outcome = await transitionDraw(gameId, (current) => finishRound(current, { by: 'time', now: Date.now() }));
  if (outcome.kind !== 'ok') {
    // Une autre requête l'a déjà fait (ou conflit passager) : on relit l'état à jour.
    return (await getDrawGame(serviceDb(), gameId))?.state ?? state;
  }
  await persistRoundKpis(outcome.state);
  await notifyDraw(gameId);
  return outcome.state;
}

/** Écriture avec une seconde chance : un incident passager ne doit pas faire perdre les indicateurs. */
async function withRetry(label: string, run: () => Promise<void>): Promise<void> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await run();
      return;
    } catch (cause) {
      console.error(`[jeux] ${label} impossible (essai ${attempt})`, cause instanceof Error ? cause.message : cause);
    }
  }
}

/** Lignes d'indicateurs de la manche en cours : une par participant (jamais un animateur en essai). */
export function kpiRows(state: DrawState): { participantId: string; role: ObservedRole; metrics: PlayerKpis }[] {
  const round = state.round;
  if (!round) return [];
  const kpis = roundKpis(state);
  const rows: { participantId: string; role: ObservedRole; metrics: PlayerKpis }[] = [];
  for (const [playerId, metrics] of Object.entries(kpis)) {
    const player = state.players[playerId];
    if (!player || player.trial || !player.participantId) continue;
    rows.push({ participantId: player.participantId, role: metrics.role === 'communicant' ? 'communicant' : 'drawer', metrics });
  }
  return rows;
}

/** Enregistre les indicateurs de la manche (idempotent : un jeu d'indicateurs par participant et par manche). */
export async function persistRoundKpis(state: DrawState): Promise<void> {
  const round = state.round;
  if (!round) return;
  const rows = kpiRows(state);
  if (rows.length === 0) return;
  const image = imageById(round.imageId);
  await withRetry('enregistrement des indicateurs du jeu de dessin', async () => {
    const db = serviceDb();
    for (const row of rows) {
      const { error: insertError } = await db.from('game_draw_observations').insert({
        game_ref: state.gameId,
        round_number: round.number,
        participant_id: row.participantId,
        kind: 'kpi',
        role: row.role,
        metrics: row.metrics as unknown as NonNullable<Json>,
        image_ref: image?.id ?? null,
        difficulty: state.config.difficulty,
        question_mode: state.config.questionMode,
      });
      // Déjà enregistrés (rejeu de la fin de manche) : rien à faire.
      if (insertError && insertError.code !== '23505') throw new GameDataError(insertError.message, insertError.code);
    }
  });
}

/** Rôle observé d'un joueur dans la manche en cours (null si hors manche). */
export function observedRoleOf(state: DrawState, playerId: string): ObservedRole | null {
  const round = state.round;
  if (!round) return null;
  if (round.communicatorId === playerId) return 'communicant';
  return round.drawerIds.includes(playerId) ? 'drawer' : null;
}

export { isBehaviorFor, type Db };
