import { describe, expect, it } from 'vitest';

import { sanitizeClientStats, strokeKpis } from './stats';
import type { Stroke } from './strokes';

describe('indicateurs déclarés par l’écran', () => {
  it('borne les valeurs et ignore tout le reste', () => {
    expect(sanitizeClientStats({ strokesDrawn: 12.6, undos: 3, clears: -4, activeMs: 9e12, firstStrokeMs: null, longestPauseMs: 'x', autre: 'ignoré' })).toEqual({
      strokesDrawn: 13, undos: 3, clears: 0, activeMs: 3_600_000, firstStrokeMs: null, longestPauseMs: 0,
    });
    expect(sanitizeClientStats(null)).toEqual({ strokesDrawn: 0, undos: 0, clears: 0, activeMs: 0, firstStrokeMs: null, longestPauseMs: 0 });
    expect(sanitizeClientStats({ firstStrokeMs: 1500 }).firstStrokeMs).toBe(1500);
    expect(sanitizeClientStats({ firstStrokeMs: Number.NaN }).firstStrokeMs).toBe(0);
  });
});

describe('indicateurs tirés des traits', () => {
  it('compte traits, points, couleurs, longueur et part du plan touchée', () => {
    const strokes: Stroke[] = [
      { color: 'rouge', w: 0.01, pts: [[0, 0.5], [1, 0.5]] },
      { color: 'rouge', w: 0.01, pts: [[0.5, 0], [0.5, 1]] },
      { color: 'bleu', w: 0.01, pts: [[0.25, 0.25]] },
    ];
    const kpis = strokeKpis(strokes);
    expect(kpis.strokes).toBe(3);
    expect(kpis.points).toBe(5);
    expect(kpis.perColor).toEqual({ rouge: 2, bleu: 1 });
    // Une traversée horizontale = 1 largeur de plan ; une verticale = 0,75 (plan 4:3).
    expect(kpis.ink).toBe(1.75);
    // Une ligne horizontale (20 cases) + une verticale (15 cases) − 1 case commune + le point bleu (case distincte).
    expect(kpis.coverage).toBe(Math.round((35 / 300) * 1000) / 1000);
  });

  it('renvoie des zéros pour un dessin vide', () => {
    expect(strokeKpis([])).toEqual({ strokes: 0, points: 0, ink: 0, perColor: {}, coverage: 0 });
  });
});
