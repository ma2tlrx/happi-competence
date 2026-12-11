/**
 * Validation des données envoyées par le jeu HAPPI Leadership (événements, indicateurs, relevés) et par le joueur
 * (ticket). Tout est borné : types, longueurs, tailles. Les objets complets sont conservés tels que le jeu les a
 * produits (format KPI_SPECIFICATION du jeu), après ces contrôles.
 */
import { z } from 'zod';

import { nicknameSchema } from '../schemas';

const UUID = z.uuid({ message: 'Identifiant invalide.' });
const ROUND = z.number().int().min(0).max(19);
/** Identifiant de joueur côté jeu : player_ref HAPPI, identifiant local d'invité (UUID) ou vide (système). */
const PLAYER = z.string().regex(/^[A-Za-z0-9-]{0,40}$/, 'Joueur invalide.');

/** Taille JSON d'une valeur, en octets. */
export function jsonSize(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

export const MAX_EVENT_BYTES = 8192;
export const MAX_REPORT_BYTES = 65536;

export const eventSchema = z
  .looseObject({
    event_id: UUID,
    round_index: ROUND,
    sequence: z.number().int().min(0).max(1_000_000),
    event_type: z.string().regex(/^[A-Z][A-Z0-9_]{1,59}$/, 'Type d’événement invalide.'),
    player_id: PLAYER,
    game_time: z.number().min(0).max(86_400),
  })
  .refine((event) => jsonSize(event) <= MAX_EVENT_BYTES, 'Événement trop volumineux.');

export const eventsBatchSchema = z.object({
  events: z.array(eventSchema).min(1, 'Aucun événement.').max(200, 'Au plus 200 événements par envoi.'),
});

export const reportSchema = z.object({
  report: z
    .looseObject({
      round_index: ROUND,
      kpi_version: z.string().regex(/^kpi-[0-9]+\.[0-9]+$/, 'Version des indicateurs invalide.'),
      leader_player_id: UUID,
      round_quality: z.enum(['ok', 'degraded']),
      event_count: z.number().int().min(0).max(1_000_000),
      kpis: z.array(z.looseObject({ code: z.string().regex(/^[A-Z][0-9]{1,2}[a-z]?$/) })).max(60),
    })
    .refine((report) => jsonSize(report) <= MAX_REPORT_BYTES, 'Rapport trop volumineux.'),
});

export const observationSchema = z.object({
  observation_id: UUID,
  player_id: UUID,
  round_index: ROUND,
  role: z.string().regex(/^[a-z_]{2,20}$/),
  criterion: z.string().regex(/^[a-z_]{2,40}$/),
  level: z.enum(['not_observable', 'not_observed', 'rarely', 'often', 'very_often']),
  behaviour: z.string().max(200).default(''),
  comment: z.string().max(1000).default(''),
  timestamp: z.iso.datetime({ offset: true }),
});

export const observationsBatchSchema = z.object({
  observations: z.array(observationSchema).min(1).max(200),
});

export const finishSchema = z.object({
  eventCount: z.number().int().min(0).max(1_000_000),
});

/** Joueur : consomme le ticket affiché par le jeu, avec le pseudo qui apparaîtra à l'écran. */
export const claimSchema = z.object({
  ticket: z.string({ message: 'Ticket requis.' }).regex(/^[A-Za-z0-9_-]{43}$/, 'Ticket invalide.'),
  nickname: nicknameSchema,
});
