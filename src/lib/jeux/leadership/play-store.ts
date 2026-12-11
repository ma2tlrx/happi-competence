import 'server-only';

import type { Json } from '@/lib/supabase/database.types';

import type { Db } from '../data';

import type { z } from 'zod';

import { newSecret, secretHash, TICKET_TTL_MS } from './pairing';
import type { eventSchema, observationSchema } from './play-schemas';

const UNIQUE_VIOLATION = '23505';

export type SlotView = { slot: number; status: 'waiting' | 'joined'; playerRef: string | null; nickname: string | null; kind: string | null };

/** Places actives d'une partie, vues par le jeu : jamais d'identité, seulement player_ref, pseudo et statut. */
export async function listSlots(db: Db, gameId: string, now: number): Promise<SlotView[]> {
  const { data, error } = await db
    .from('game_leadership_players')
    .select('slot, player_ref, nickname, kind, claimed_at, ticket_expires_at')
    .eq('game_id', gameId)
    .is('released_at', null)
    .order('slot');
  if (error) throw error;
  return (data ?? [])
    .filter((row) => row.claimed_at || Date.parse(row.ticket_expires_at) > now)
    .map((row) =>
      row.claimed_at
        ? { slot: row.slot, status: 'joined' as const, playerRef: row.player_ref, nickname: row.nickname, kind: row.kind }
        : { slot: row.slot, status: 'waiting' as const, playerRef: null, nickname: null, kind: null },
    );
}

/** Libère la place (ticket et liaison révoqués). Sans effet si elle est déjà libre. */
export async function releaseSlot(db: Db, gameId: string, slot: number, now: number): Promise<void> {
  const { error } = await db
    .from('game_leadership_players')
    .update({ released_at: new Date(now).toISOString(), ticket_hash: null })
    .eq('game_id', gameId)
    .eq('slot', slot)
    .is('released_at', null);
  if (error) throw error;
}

/** Nouveau ticket pour une place : l'éventuel occupant ou ticket précédent est libéré d'abord. */
export async function createTicket(db: Db, gameId: string, slot: number, now: number): Promise<{ ticket: string; expiresAt: string } | null> {
  await releaseSlot(db, gameId, slot, now);
  const ticket = newSecret();
  const expiresAt = new Date(now + TICKET_TTL_MS).toISOString();
  const { error } = await db
    .from('game_leadership_players')
    .insert({ game_id: gameId, slot, ticket_hash: secretHash(ticket), ticket_expires_at: expiresAt });
  if (error) {
    if (error.code === UNIQUE_VIOLATION) return null;
    throw error;
  }
  return { ticket, expiresAt };
}

export type ClaimOutcome = 'joined' | 'invalid' | 'already_in_game' | 'game_closed';

/**
 * Le joueur connecté consomme le ticket. Contrôles : ticket connu, non expiré, non consommé, place non libérée,
 * partie ouverte, joueur pas déjà dans la partie. La mise à jour répète les conditions (consommation unique).
 */
export async function claimTicket(
  db: Db,
  input: { ticket: string; nickname: string; userId: string; participantId: string | null; trial: boolean },
  now: number,
): Promise<ClaimOutcome> {
  const { data: row, error } = await db
    .from('game_leadership_players')
    .select('id, game_id, ticket_expires_at, game_leadership_games ( status )')
    .eq('ticket_hash', secretHash(input.ticket))
    .is('released_at', null)
    .is('claimed_at', null)
    .maybeSingle();
  if (error) throw error;
  if (!row || Date.parse(row.ticket_expires_at) <= now) return 'invalid';
  if (row.game_leadership_games?.status !== 'open') return 'game_closed';
  const { data: updated, error: updateError } = await db
    .from('game_leadership_players')
    .update({
      ticket_hash: null,
      claimed_at: new Date(now).toISOString(),
      kind: input.trial ? 'trial' : 'participant',
      user_id: input.userId,
      participant_id: input.trial ? null : input.participantId,
      nickname: input.nickname,
    })
    .eq('id', row.id)
    .is('claimed_at', null)
    .is('released_at', null)
    .select('id');
  if (updateError) {
    if (updateError.code === UNIQUE_VIOLATION) return 'already_in_game';
    throw updateError;
  }
  return (updated?.length ?? 0) === 1 ? 'joined' : 'invalid';
}

/** Joueurs HAPPI participants de la partie (player_ref → participant_id), pour lier indicateurs et relevés. */
export async function participantRefs(db: Db, gameId: string): Promise<Map<string, string>> {
  const { data, error } = await db
    .from('game_leadership_players')
    .select('player_ref, participant_id')
    .eq('game_id', gameId)
    .eq('kind', 'participant')
    .not('claimed_at', 'is', null);
  if (error) throw error;
  return new Map((data ?? []).filter((row) => row.participant_id).map((row) => [row.player_ref, row.participant_id!]));
}

/**
 * Enregistre un lot d'événements (idempotent : un event_id déjà reçu est ignoré). Renvoie les event_id désormais
 * conservés par le serveur : le jeu peut les retirer de sa file d'envoi.
 */
export async function storeEvents(db: Db, gameId: string, events: z.infer<typeof eventSchema>[]): Promise<string[]> {
  const rows = events.map((event) => ({
    event_id: event.event_id,
    game_id: gameId,
    round_index: event.round_index,
    sequence: event.sequence,
    event_type: event.event_type,
    player_ref: event.player_id,
    game_time: event.game_time,
    payload: event as unknown as NonNullable<Json>,
  }));
  const { error } = await db.from('game_leadership_events').upsert(rows, { onConflict: 'event_id', ignoreDuplicates: true });
  if (error) throw error;
  // Un event_id déjà utilisé par une AUTRE partie n'est pas accusé : il ne doit pas disparaître de la file du jeu.
  const { data, error: readError } = await db
    .from('game_leadership_events')
    .select('event_id')
    .eq('game_id', gameId)
    .in('event_id', rows.map((row) => row.event_id));
  if (readError) throw readError;
  return (data ?? []).map((row) => row.event_id);
}

/** Manche rejouée par le jeu après une interruption : ses événements précédents sont supprimés. */
export async function resetRound(db: Db, gameId: string, roundIndex: number): Promise<void> {
  const { error } = await db.from('game_leadership_events').delete().eq('game_id', gameId).eq('round_index', roundIndex);
  if (error) throw error;
}

export async function countEvents(db: Db, gameId: string): Promise<number> {
  const { count, error } = await db.from('game_leadership_events').select('event_id', { count: 'exact', head: true }).eq('game_id', gameId);
  if (error) throw error;
  return count ?? 0;
}

/** Enregistre (ou remplace, même version) les indicateurs d'une manche dont le Chef est un participant HAPPI. */
export async function storeReport(
  db: Db,
  gameId: string,
  participantId: string,
  report: { round_index: number; kpi_version: string; leader_player_id: string; round_quality: 'ok' | 'degraded'; event_count: number },
): Promise<void> {
  const { error } = await db.from('game_leadership_results').upsert(
    {
      game_id: gameId,
      round_index: report.round_index,
      leader_ref: report.leader_player_id,
      participant_id: participantId,
      kpi_version: report.kpi_version,
      round_quality: report.round_quality,
      event_count: report.event_count,
      report: report as unknown as NonNullable<Json>,
      received_at: new Date().toISOString(),
    },
    { onConflict: 'game_id,round_index,kpi_version' },
  );
  if (error) throw error;
}

/** Enregistre (ou remplace) les relevés de l'animateur portant sur des participants HAPPI. */
export async function storeObservations(
  db: Db,
  game: { id: string; owner_id: string },
  observations: (z.infer<typeof observationSchema> & { participantId: string })[],
): Promise<void> {
  if (observations.length === 0) return;
  // Un observation_id appartenant à une autre partie n'est jamais écrasé.
  const { data: foreign, error: readError } = await db
    .from('game_leadership_observations')
    .select('observation_id')
    .neq('game_id', game.id)
    .in('observation_id', observations.map((o) => o.observation_id));
  if (readError) throw readError;
  const taken = new Set((foreign ?? []).map((row) => row.observation_id));
  const own = observations.filter((o) => !taken.has(o.observation_id));
  if (own.length === 0) return;
  const { error } = await db.from('game_leadership_observations').upsert(
    own.map((o) => ({
      observation_id: o.observation_id,
      game_id: game.id,
      round_index: o.round_index,
      player_ref: o.player_id,
      participant_id: o.participantId,
      recorded_by: game.owner_id,
      role: o.role,
      criterion: o.criterion,
      level: o.level,
      behaviour: o.behaviour,
      comment: o.comment,
      observed_at: o.timestamp,
    })),
    { onConflict: 'observation_id' },
  );
  if (error) throw error;
}
