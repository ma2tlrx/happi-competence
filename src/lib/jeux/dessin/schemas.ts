import { z } from 'zod';

import { nicknameSchema } from '../schemas';
import { MAX_DURATION_SEC, MAX_ROUNDS, MIN_DURATION_SEC } from './engine';
import { NOTE_MAX } from './observation';

const uuid = z.string().uuid('Identifiant invalide.');
const color = z.enum(['rouge', 'bleu', 'jaune', 'vert']);

export const drawCreateSchema = z.object({
  maxPlayers: z.number({ message: 'Nombre de joueurs invalide.' }).int().min(2, 'Au moins 2 joueurs.').max(4, '4 joueurs au maximum.'),
  difficulty: z.enum(['facile', 'moyen', 'difficile'], { message: 'Difficulté invalide.' }),
  durationSec: z.number({ message: 'Durée invalide.' }).int().min(MIN_DURATION_SEC, 'Durée trop courte.').max(MAX_DURATION_SEC, 'Durée trop longue.'),
  questionMode: z.enum(['libre', 'communicant', 'oui_non'], { message: 'Mode de communication invalide.' }),
  rounds: z.number({ message: 'Nombre de manches invalide.' }).int().min(1, 'Au moins 1 manche.').max(MAX_ROUNDS, `${MAX_ROUNDS} manches au maximum.`),
});

export const drawJoinSchema = z.object({ nickname: nicknameSchema, trial: z.boolean().optional().default(false) });

export const drawStartSchema = z.object({ communicatorId: uuid });

export const drawAssignSchema = z.object({
  /** Répartition choisie par le communicant (identifiant du dessinateur → couleurs). */
  assignment: z.record(uuid, z.array(color).min(1).max(4)).optional(),
  /** Nombre de modifications de la répartition avant validation (déclaré par l'écran). */
  reassignments: z.number().int().min(0).max(500).optional(),
  /** Animateur : applique la répartition automatique (secours). */
  auto: z.boolean().optional(),
});

/** Traits : validés et nettoyés par `sanitizeStrokes` ; ici seulement la forme générale et la taille. */
export const drawStrokesSchema = z.object({
  strokes: z.array(z.unknown()).max(400),
  stats: z.unknown().optional(),
  final: z.boolean().optional().default(false),
});

export const drawObservationSchema = z.object({
  playerId: uuid,
  behavior: z.string().regex(/^[a-z_]{2,40}$/, 'Comportement invalide.'),
  tone: z.enum(['strength', 'watch'], { message: 'Tonalité invalide.' }),
  note: z.string().trim().max(NOTE_MAX, 'Note trop longue.').optional(),
});

export { uuid as drawUuid };
