import { describe, expect, it } from 'vitest';

import { BEHAVIORS, behaviorLabel, isBehaviorFor } from './observation';
import { drawAssignSchema, drawCreateSchema, drawJoinSchema, drawObservationSchema, drawStrokesSchema } from './schemas';

const id = '3f8d2b1e-8c0a-4f6e-9a55-0b9f5e1f7a10';

describe('schémas des routes du jeu de dessin', () => {
  it('valide la création d’une partie', () => {
    const base = { maxPlayers: 4, difficulty: 'moyen', durationSec: 300, questionMode: 'oui_non', rounds: 3 };
    expect(drawCreateSchema.safeParse(base).success).toBe(true);
    for (const bad of [{ maxPlayers: 1 }, { maxPlayers: 5 }, { difficulty: 'expert' }, { durationSec: 5 }, { questionMode: 'tous' }, { rounds: 0 }, { rounds: 9 }]) {
      expect(drawCreateSchema.safeParse({ ...base, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('valide le pseudo à l’entrée', () => {
    expect(drawJoinSchema.safeParse({ nickname: 'Alice' }).success).toBe(true);
    expect(drawJoinSchema.parse({ nickname: 'Alice' }).trial).toBe(false);
    expect(drawJoinSchema.safeParse({ nickname: 'A' }).success).toBe(false);
  });

  it('valide la répartition des couleurs (la cohérence est vérifiée par le moteur)', () => {
    expect(drawAssignSchema.safeParse({ assignment: { [id]: ['rouge', 'bleu'] }, reassignments: 2 }).success).toBe(true);
    expect(drawAssignSchema.safeParse({ assignment: { [id]: ['orange'] } }).success).toBe(false);
    expect(drawAssignSchema.safeParse({ assignment: { 'pas-un-uuid': ['rouge'] } }).success).toBe(false);
    expect(drawAssignSchema.safeParse({ auto: true }).success).toBe(true);
  });

  it('limite le nombre de traits d’un envoi', () => {
    expect(drawStrokesSchema.safeParse({ strokes: [], final: true }).success).toBe(true);
    expect(drawStrokesSchema.safeParse({ strokes: Array.from({ length: 401 }, () => ({})) }).success).toBe(false);
    expect(drawStrokesSchema.safeParse({ strokes: 'x' }).success).toBe(false);
  });

  it('valide un comportement relevé', () => {
    expect(drawObservationSchema.safeParse({ playerId: id, behavior: 'ecoute', tone: 'strength', note: 'A reformulé deux fois.' }).success).toBe(true);
    expect(drawObservationSchema.safeParse({ playerId: id, behavior: 'Écoute!', tone: 'strength' }).success).toBe(false);
    expect(drawObservationSchema.safeParse({ playerId: id, behavior: 'ecoute', tone: 'bien' }).success).toBe(false);
    expect(drawObservationSchema.safeParse({ playerId: id, behavior: 'ecoute', tone: 'watch', note: 'x'.repeat(1001) }).success).toBe(false);
  });
});

describe('comportements observables', () => {
  it('distingue ceux du communicant et ceux du dessinateur', () => {
    expect(isBehaviorFor('communicant', 'consigne_precise')).toBe(true);
    expect(isBehaviorFor('drawer', 'consigne_precise')).toBe(false);
    expect(isBehaviorFor('drawer', 'question_pertinente')).toBe(true);
    expect(isBehaviorFor('communicant', 'question_pertinente')).toBe(false);
    expect(behaviorLabel('cooperation')).toBe('Coopération');
    expect(behaviorLabel('inconnu')).toBe('inconnu');
  });

  it('n’a ni doublon de code ni code hors du format accepté par la base', () => {
    for (const role of ['communicant', 'drawer'] as const) {
      const codes = BEHAVIORS[role].map((entry) => entry.code);
      expect(new Set(codes).size).toBe(codes.length);
      codes.forEach((code) => expect(code).toMatch(/^[a-z_]{2,40}$/));
    }
  });
});
