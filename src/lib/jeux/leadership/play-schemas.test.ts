import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { formatKpi } from './labels';
import { claimSchema, eventsBatchSchema, finishSchema, observationsBatchSchema, reportSchema } from './play-schemas';

const event = (extra: Record<string, unknown> = {}) => ({
  event_id: randomUUID(),
  session_id: randomUUID(),
  sequence: 3,
  player_id: randomUUID(),
  actor_kind: 'leader',
  event_type: 'TASK_ASSIGNED',
  game_time: 12.5,
  round_index: 0,
  event_data: { task_id: 4, target_player_id: randomUUID() },
  ...extra,
});

describe('événements envoyés par le jeu', () => {
  it('accepte le format du jeu et conserve tous ses champs', () => {
    const parsed = eventsBatchSchema.safeParse({ events: [event(), event({ player_id: '' })] });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.events[0]).toHaveProperty('event_data.task_id', 4);
  });

  it('refuse un lot vide, trop gros, un type ou un joueur mal formés, un événement trop volumineux', () => {
    expect(eventsBatchSchema.safeParse({ events: [] }).success).toBe(false);
    expect(eventsBatchSchema.safeParse({ events: Array.from({ length: 201 }, () => event()) }).success).toBe(false);
    expect(eventsBatchSchema.safeParse({ events: [event({ event_type: 'task assigned' })] }).success).toBe(false);
    expect(eventsBatchSchema.safeParse({ events: [event({ player_id: 'jean.dupont@exemple.fr' })] }).success).toBe(false);
    expect(eventsBatchSchema.safeParse({ events: [event({ round_index: 20 })] }).success).toBe(false);
    expect(eventsBatchSchema.safeParse({ events: [event({ event_data: { detail: 'x'.repeat(9000) } })] }).success).toBe(false);
  });
});

describe('rapport de manche', () => {
  const report = { round_index: 1, kpi_version: 'kpi-0.7', leader_player_id: randomUUID(), round_quality: 'ok', event_count: 120, kpis: [{ code: 'C3', value: 75 }] };

  it('accepte un rapport versionné', () => {
    expect(reportSchema.safeParse({ report }).success).toBe(true);
    expect(reportSchema.safeParse({ report: { ...report, kpis: [{ code: 'B3b' }, { code: 'E7' }] } }).success).toBe(true);
  });

  it('refuse une version, une qualité ou un code d’indicateur inconnus', () => {
    expect(reportSchema.safeParse({ report: { ...report, kpi_version: '0.7' } }).success).toBe(false);
    expect(reportSchema.safeParse({ report: { ...report, round_quality: 'parfait' } }).success).toBe(false);
    expect(reportSchema.safeParse({ report: { ...report, kpis: [{ code: 'score' }] } }).success).toBe(false);
  });
});

describe('relevés, clôture, ticket', () => {
  it('valide la grille de l’animateur', () => {
    const o = { observation_id: randomUUID(), player_id: randomUUID(), round_index: 0, role: 'leader', criterion: 'stays_calm', level: 'often', comment: 'Calme', timestamp: new Date().toISOString() };
    expect(observationsBatchSchema.safeParse({ observations: [o] }).success).toBe(true);
    expect(observationsBatchSchema.safeParse({ observations: [{ ...o, level: 'excellent' }] }).success).toBe(false);
    expect(observationsBatchSchema.safeParse({ observations: [{ ...o, comment: 'x'.repeat(1001) }] }).success).toBe(false);
  });

  it('valide la clôture et le ticket', () => {
    expect(finishSchema.safeParse({ eventCount: 340 }).success).toBe(true);
    expect(finishSchema.safeParse({ eventCount: -1 }).success).toBe(false);
    expect(claimSchema.safeParse({ ticket: 'a'.repeat(43), nickname: 'Sam' }).success).toBe(true);
    expect(claimSchema.safeParse({ ticket: 'court', nickname: 'Sam' }).success).toBe(false);
  });
});

describe('affichage des indicateurs', () => {
  it('montre la mesure et sa confiance, ou la raison de son absence', () => {
    expect(formatKpi({ has_value: true, value: 75, unit: '%', confidence: 'medium', status: 'ok' })).toBe('75 % (confiance moyenne)');
    expect(formatKpi({ has_value: true, value: 0.8, unit: 'ratio', confidence: 'low', status: 'ok' })).toBe('0,8 (confiance faible)');
    expect(formatKpi({ has_value: false, value: 0, unit: '%', confidence: '', status: 'not_observable' })).toBe('non observable');
  });
});
