import { call, type ApiResult } from '../client-http';
import type { DrawView } from './engine';
import type { DrawColor } from './palette';
import type { Tone } from './observation';
import type { ClientStats } from './stats';
import type { Stroke } from './strokes';

export type { ApiResult, DrawView };

/**
 * Appels réseau du navigateur vers `/api/jeux/dessin/**`. Aucune logique de jeu ici : le serveur décide de tout (rôles, image,
 * chronomètre). L'identité vient de la session (cookies), jamais d'un jeton.
 */
const BASE = '/api/jeux/dessin/games';

export type GameResponse = { game: DrawView; serverNow: number };
export type CreateInput = { maxPlayers: number; difficulty: 'facile' | 'moyen' | 'difficile'; durationSec: number; questionMode: 'libre' | 'communicant' | 'oui_non'; rounds: number };
export type ObservationRow = { id: string; playerId: string | null; round: number; behavior: string; tone: Tone; note: string | null; createdAt: string };

export const dessinApi = {
  create: (input: CreateInput) => call<{ gameId: string; code: string }>(BASE, { method: 'POST', body: input }),
  lookup: (code: string) => call<GameResponse>(`${BASE}?code=${encodeURIComponent(code)}`),
  get: (id: string) => call<GameResponse>(`${BASE}/${id}`),
  join: (id: string, nickname: string, trial: boolean) => call<{ playerId: string; nickname: string; trial: boolean }>(`${BASE}/${id}/join`, { method: 'POST', body: { nickname, trial } }),
  start: (id: string, communicatorId: string) => call<GameResponse>(`${BASE}/${id}/start`, { method: 'POST', body: { communicatorId } }),
  assign: (id: string, assignment: Record<string, DrawColor[]>, reassignments: number) => call<GameResponse>(`${BASE}/${id}/assign`, { method: 'POST', body: { assignment, reassignments } }),
  autoAssign: (id: string) => call<GameResponse>(`${BASE}/${id}/assign`, { method: 'POST', body: { auto: true } }),
  strokes: (id: string, strokes: Stroke[], stats: ClientStats, final: boolean) => call<{ ok: true; status: string }>(`${BASE}/${id}/strokes`, { method: 'POST', body: { strokes, stats, final } }),
  finish: (id: string) => call<GameResponse>(`${BASE}/${id}/finish`, { method: 'POST', body: {} }),
  next: (id: string) => call<GameResponse>(`${BASE}/${id}/next`, { method: 'POST', body: {} }),
  end: (id: string) => call<GameResponse>(`${BASE}/${id}/end`, { method: 'POST', body: {} }),
  observe: (id: string, input: { playerId: string; behavior: string; tone: Tone; note?: string }) => call<ObservationRow>(`${BASE}/${id}/observations`, { method: 'POST', body: input }),
  observations: (id: string) => call<{ observations: ObservationRow[] }>(`${BASE}/${id}/observations`),
  unobserve: (id: string, observationId: string) => call<{ ok: true }>(`${BASE}/${id}/observations/${observationId}`, { method: 'DELETE' }),
};

/** Dernière sauvegarde quand la page se ferme (au mieux : le navigateur peut la refuser si le corps est trop gros). */
export function sendStrokesOnLeave(gameId: string, strokes: Stroke[], stats: ClientStats): void {
  try {
    void fetch(`${BASE}/${gameId}/strokes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strokes, stats, final: false }),
      keepalive: true,
      credentials: 'same-origin',
    });
  } catch {
    // Sans effet : la sauvegarde régulière a déjà gardé l'essentiel.
  }
}
