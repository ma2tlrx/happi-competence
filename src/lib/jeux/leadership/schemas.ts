/**
 * Validation des corps de requête des routes /api/jeux/leadership. Messages en français, sans détail technique.
 */
import { z } from 'zod';

import { normalizeUserCode } from './pairing';

/** Code d'appairage saisi par l'animateur (« ABCD-EFGH », tirets et minuscules tolérés). */
export const approveSchema = z.object({
  userCode: z
    .string({ message: 'Code requis.' })
    .max(20, 'Code d’appairage invalide.')
    .transform((value, ctx) => {
      const code = normalizeUserCode(value);
      if (!code) {
        ctx.issues.push({ code: 'custom', message: 'Code d’appairage invalide.', input: value });
        return z.NEVER;
      }
      return code;
    }),
});

/** Échange du secret d'appairage contre le jeton d'appareil. */
export const tokenSchema = z.object({
  deviceCode: z.string({ message: 'Secret requis.' }).regex(/^[A-Za-z0-9_-]{43}$/, 'Secret d’appairage invalide.'),
});

const version = (label: string) => z.string({ message: `${label} requise.` }).regex(/^[A-Za-z0-9._-]{1,40}$/, `${label} invalide.`);

/** Création d'une partie par le jeu : scénario et versions, rien d'autre. */
export const createGameSchema = z.object({
  scenarioId: z.string({ message: 'Scénario requis.' }).regex(/^[a-z0-9_-]{2,60}$/, 'Scénario invalide.'),
  scenarioVersion: version('Version du scénario'),
  gameVersion: version('Version du jeu'),
});
