import { describe, expect, it } from 'vitest';

import { LIMITS, sanitizeStrokes, simplifyStroke, toRelative } from './strokes';

describe('traits', () => {
  it('convertit une position en coordonnées relatives, indépendantes de la taille de l’écran', () => {
    const small = toRelative(150, 100, { left: 50, top: 50, width: 200, height: 150 });
    const large = toRelative(850, 550, { left: 100, top: 100, width: 1500, height: 1125 });
    expect(small).toEqual([0.5, 0.3333]);
    expect(large).toEqual([0.5, 0.4]);
    // Mêmes positions relatives sur deux écrans de tailles différentes → même point.
    expect(toRelative(50 + 100, 50 + 75, { left: 50, top: 50, width: 200, height: 150 })).toEqual(toRelative(100 + 750, 100 + 562.5, { left: 100, top: 100, width: 1500, height: 1125 }));
    expect(toRelative(-50, 9999, { left: 0, top: 0, width: 100, height: 100 })).toEqual([0, 1]);
    expect(toRelative(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual([0, 0]);
  });

  it('ne garde que les couleurs autorisées et borne les coordonnées', () => {
    const raw = [
      { color: 'rouge', w: 0.01, pts: [[0.1, 0.2], [1.4, -3], [0.5, 0.5]] },
      { color: 'bleu', w: 0.01, pts: [[0.2, 0.2]] },
      { color: 'orange', w: 0.01, pts: [[0.2, 0.2]] },
      { color: 'rouge', w: 5, pts: [[0.3, 0.3]] },
      { color: 'rouge', w: 0.01, pts: [] },
      { color: 'rouge', w: 0.01, pts: [['x', 1], [Number.NaN, 0.3], [0.4, 0.4]] },
      null,
      'texte',
    ];
    const clean = sanitizeStrokes(raw, ['rouge']);
    expect(clean).toHaveLength(3);
    expect(clean[0]).toEqual({ color: 'rouge', w: 0.01, pts: [[0.1, 0.2], [1, 0], [0.5, 0.5]] });
    expect(clean[1]!.w).toBe(LIMITS.maxWidth);
    expect(clean[2]!.pts).toEqual([[0.4, 0.4]]);
  });

  it('refuse tout ce qui n’est pas une liste, et limite les volumes', () => {
    expect(sanitizeStrokes({}, ['rouge'])).toEqual([]);
    expect(sanitizeStrokes(null, ['rouge'])).toEqual([]);
    const many = Array.from({ length: 1000 }, () => ({ color: 'rouge', w: 0.01, pts: [[0.1, 0.1]] }));
    expect(sanitizeStrokes(many, ['rouge']).length).toBe(LIMITS.maxStrokes);
    const long = [{ color: 'rouge', w: 0.01, pts: Array.from({ length: 5000 }, (_, i) => [i / 5000, 0.5]) }];
    expect(sanitizeStrokes(long, ['rouge'])[0]!.pts.length).toBe(LIMITS.maxPointsPerStroke);
  });

  it('allège un trait sans changer ses extrémités', () => {
    const points: [number, number][] = [[0, 0], [0.0001, 0.0001], [0.0002, 0.0002], [0.5, 0.5], [0.5001, 0.5], [1, 1]];
    const simple = simplifyStroke(points);
    expect(simple[0]).toEqual([0, 0]);
    expect(simple.at(-1)).toEqual([1, 1]);
    expect(simple.length).toBeLessThan(points.length);
    expect(simplifyStroke([[0, 0]])).toEqual([[0, 0]]);
  });
});
