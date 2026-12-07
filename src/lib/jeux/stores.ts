/**
 * États vivants des parties, stockés dans game_states (Quiz) et game_undercover_games
 * (Undercover). Ces tables n'ont aucun droit côté client : seul le client de service les lit.
 * Chaque écriture contrôle la version lue (verrou optimiste, voir state-store.ts) et renouvelle
 * l'expiration.
 */
import type { Json } from '@/lib/supabase/database.types';

import { GameDataError, type Db } from './data';
import type { QuizState } from './quiz-engine';
import { mutateState, type StateStore } from './state-store';
import type { DrawState } from './dessin/engine';
import type { UndercoverState } from './undercover-engine';

export const QUIZ_TTL_MS = 24 * 60 * 60 * 1000;
export const UNDERCOVER_TTL_MS = 4 * 60 * 60 * 1000;
export const DRAW_TTL_MS = 4 * 60 * 60 * 1000;

const expiresAt = (ttl: number) => new Date(Date.now() + ttl).toISOString();
const isExpired = (value: string) => new Date(value).getTime() < Date.now();

// ── Quiz ────────────────────────────────────────────────────────────────────
export function quizStore(db: Db): StateStore<QuizState> {
  return {
    async read(id) {
      const { data, error } = await db.from('game_states').select('state, version, expires_at').eq('id', id).maybeSingle();
      if (error) throw new GameDataError(error.message, error.code);
      if (!data || isExpired(data.expires_at)) return null;
      return { state: data.state as unknown as QuizState, version: data.version };
    },
    async write(id, state, expectedVersion) {
      const { data, error } = await db
        .from('game_states')
        .update({ state: state as unknown as NonNullable<Json>, version: expectedVersion + 1, expires_at: expiresAt(QUIZ_TTL_MS) })
        .eq('id', id)
        .eq('version', expectedVersion)
        .select('id');
      if (error) throw new GameDataError(error.message, error.code);
      return (data?.length ?? 0) > 0;
    },
  };
}

export async function createQuizState(db: Db, state: QuizState): Promise<void> {
  const { error } = await db
    .from('game_states')
    .upsert({ id: state.sessionId, state: state as unknown as NonNullable<Json>, version: 1, expires_at: expiresAt(QUIZ_TTL_MS) });
  if (error) throw new GameDataError(error.message, error.code);
}

export async function getQuizState(db: Db, sessionId: string): Promise<QuizState | null> {
  return (await quizStore(db).read(sessionId))?.state ?? null;
}

export async function deleteQuizState(db: Db, sessionId: string): Promise<void> {
  await db.from('game_states').delete().eq('id', sessionId);
}

export function mutateQuiz<R, E extends string>(db: Db, sessionId: string, fn: Parameters<typeof mutateState<QuizState, R, E>>[2]) {
  return mutateState<QuizState, R, E>(quizStore(db), sessionId, fn);
}

// ── Undercover ──────────────────────────────────────────────────────────────
export function undercoverStore(db: Db): StateStore<UndercoverState> {
  return {
    async read(id) {
      const { data, error } = await db.from('game_undercover_games').select('state, version, expires_at').eq('id', id).maybeSingle();
      if (error) throw new GameDataError(error.message, error.code);
      if (!data || isExpired(data.expires_at)) return null;
      return { state: data.state as unknown as UndercoverState, version: data.version };
    },
    async write(id, state, expectedVersion) {
      const { data, error } = await db
        .from('game_undercover_games')
        .update({ state: state as unknown as NonNullable<Json>, version: expectedVersion + 1, expires_at: expiresAt(UNDERCOVER_TTL_MS) })
        .eq('id', id)
        .eq('version', expectedVersion)
        .select('id');
      if (error) throw new GameDataError(error.message, error.code);
      return (data?.length ?? 0) > 0;
    },
  };
}

/** Insère une nouvelle partie ; `false` si le code est déjà pris (collision, à retenter avec un autre). */
export async function insertUndercoverGame(db: Db, ownerId: string, state: UndercoverState): Promise<boolean> {
  const { error } = await db
    .from('game_undercover_games')
    .insert({ id: state.gameId, owner_id: ownerId, code: state.code, state: state as unknown as NonNullable<Json>, version: 1, expires_at: expiresAt(UNDERCOVER_TTL_MS) });
  if (!error) return true;
  if (error.code === '23505') return false;
  throw new GameDataError(error.message, error.code);
}

export async function getUndercoverGame(db: Db, id: string): Promise<{ state: UndercoverState; ownerId: string } | null> {
  const { data, error } = await db.from('game_undercover_games').select('state, owner_id, expires_at').eq('id', id).maybeSingle();
  if (error) throw new GameDataError(error.message, error.code);
  if (!data || isExpired(data.expires_at)) return null;
  return { state: data.state as unknown as UndercoverState, ownerId: data.owner_id };
}

export async function getUndercoverGameByCode(db: Db, code: string): Promise<UndercoverState | null> {
  const { data, error } = await db.from('game_undercover_games').select('state, expires_at').eq('code', code.toUpperCase()).maybeSingle();
  if (error) throw new GameDataError(error.message, error.code);
  if (!data || isExpired(data.expires_at)) return null;
  return data.state as unknown as UndercoverState;
}

export async function deleteUndercoverGame(db: Db, id: string): Promise<void> {
  await db.from('game_undercover_games').delete().eq('id', id);
}

export function mutateUndercover<R, E extends string>(db: Db, gameId: string, fn: Parameters<typeof mutateState<UndercoverState, R, E>>[2]) {
  return mutateState<UndercoverState, R, E>(undercoverStore(db), gameId, fn);
}

// ── Communication par dessin ────────────────────────────────────────────────
/**
 * L'état d'une partie de dessin contient les traits de tous les joueurs (jusqu'à environ 1 Mo). Chaque écran le lit toutes
 * les 2 secondes : relire ce gros bloc à chaque fois saturait la base dès 4 ou 5 écrans (lenteurs, erreurs 500). On garde donc
 * en mémoire du serveur le dernier état connu de chaque partie, avec son numéro de version : une lecture ne demande d'abord à
 * la base que la version (quelques octets) et ne recharge l'état complet que s'il a changé. Toute écriture passe toujours par
 * le verrou optimiste de la base : plusieurs processus serveur restent cohérents (un cache périmé est simplement rechargé).
 */
type DrawRow = { state: DrawState; version: number; ownerId: string };
const drawCache = new Map<string, DrawRow & { expiresAt: string }>();
const DRAW_CACHE_SIZE = 50;

function rememberDraw(id: string, row: DrawRow & { expiresAt: string }) {
  drawCache.delete(id);
  drawCache.set(id, row);
  while (drawCache.size > DRAW_CACHE_SIZE) drawCache.delete(drawCache.keys().next().value!);
}

/** Dernier état d'une partie (version, propriétaire). L'objet renvoyé est partagé : ne pas le modifier. */
async function readDrawRow(db: Db, id: string): Promise<DrawRow | null> {
  const head = await db.from('game_draw_games').select('version, owner_id, expires_at').eq('id', id).maybeSingle();
  if (head.error) throw new GameDataError(head.error.message, head.error.code);
  if (!head.data || isExpired(head.data.expires_at)) {
    drawCache.delete(id);
    return null;
  }
  const cached = drawCache.get(id);
  if (cached && cached.version === head.data.version) return cached;
  const { data, error } = await db.from('game_draw_games').select('state, version, owner_id, expires_at').eq('id', id).maybeSingle();
  if (error) throw new GameDataError(error.message, error.code);
  if (!data || isExpired(data.expires_at)) return null;
  const row = { state: data.state as unknown as DrawState, version: data.version, ownerId: data.owner_id, expiresAt: data.expires_at };
  rememberDraw(id, row);
  return row;
}

export function drawStore(db: Db): StateStore<DrawState> {
  return {
    async read(id) {
      const row = await readDrawRow(db, id);
      // Copie : une mutation peut modifier l'état reçu en place, l'état en mémoire doit rester intact.
      return row ? { state: structuredClone(row.state), version: row.version } : null;
    },
    async write(id, state, expectedVersion) {
      const expires = expiresAt(DRAW_TTL_MS);
      const { data, error } = await db
        .from('game_draw_games')
        .update({ state: state as unknown as NonNullable<Json>, version: expectedVersion + 1, expires_at: expires })
        .eq('id', id)
        .eq('version', expectedVersion)
        .select('id, owner_id');
      if (error) throw new GameDataError(error.message, error.code);
      const written = data?.[0];
      if (!written) return false;
      rememberDraw(id, { state, version: expectedVersion + 1, ownerId: written.owner_id, expiresAt: expires });
      return true;
    },
  };
}

/** Insère une nouvelle partie de dessin ; `false` si le code est déjà pris (à retenter avec un autre). */
export async function insertDrawGame(db: Db, ownerId: string, state: DrawState): Promise<boolean> {
  const { error } = await db
    .from('game_draw_games')
    .insert({ id: state.gameId, owner_id: ownerId, code: state.code, state: state as unknown as NonNullable<Json>, version: 1, expires_at: expiresAt(DRAW_TTL_MS) });
  if (!error) return true;
  if (error.code === '23505') return false;
  throw new GameDataError(error.message, error.code);
}

/** Partie de dessin (lecture seule : l'état renvoyé est partagé avec la mémoire du serveur, ne pas le modifier). */
export async function getDrawGame(db: Db, id: string): Promise<{ state: DrawState; ownerId: string; version: number } | null> {
  const row = await readDrawRow(db, id);
  return row ? { state: row.state, ownerId: row.ownerId, version: row.version } : null;
}

export async function getDrawGameByCode(db: Db, code: string): Promise<DrawState | null> {
  const { data, error } = await db.from('game_draw_games').select('state, expires_at').eq('code', code.toUpperCase()).maybeSingle();
  if (error) throw new GameDataError(error.message, error.code);
  if (!data || isExpired(data.expires_at)) return null;
  return data.state as unknown as DrawState;
}

export function mutateDraw<R, E extends string>(db: Db, gameId: string, fn: Parameters<typeof mutateState<DrawState, R, E>>[2]) {
  return mutateState<DrawState, R, E>(drawStore(db), gameId, fn);
}
