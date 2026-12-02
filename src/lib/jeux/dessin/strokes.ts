import { isDrawColor, type DrawColor } from './palette';

/**
 * Traits des dessinateurs. Un point est un couple [x, y] relatif au plan (0 à 1 dans les deux sens) ;
 * l'épaisseur `w` est relative à la largeur du plan. Tout ce qui vient d'un navigateur est nettoyé ici
 * (couleurs autorisées, bornes, volumes) avant d'être gardé : le serveur ne fait jamais confiance au client.
 */
export type Stroke = { color: DrawColor; w: number; pts: [number, number][] };

export const LIMITS = {
  maxStrokes: 300,
  maxPointsPerStroke: 800,
  maxTotalPoints: 20_000,
  minWidth: 0.004,
  maxWidth: 0.03,
  defaultWidth: 0.012,
} as const;

const round = (value: number) => Math.round(value * 10_000) / 10_000;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Nettoie des traits reçus : couleur dans `allowed`, au moins un point, coordonnées bornées à [0, 1] et
 * arrondies, épaisseur bornée, volumes limités. Les traits invalides sont écartés (jamais d'exception).
 */
export function sanitizeStrokes(raw: unknown, allowed: readonly DrawColor[]): Stroke[] {
  if (!Array.isArray(raw)) return [];
  const result: Stroke[] = [];
  let total = 0;
  for (const item of raw.slice(0, LIMITS.maxStrokes)) {
    if (!item || typeof item !== 'object') continue;
    const { color, w, pts } = item as { color?: unknown; w?: unknown; pts?: unknown };
    if (!isDrawColor(color) || !allowed.includes(color) || !Array.isArray(pts)) continue;
    const points: [number, number][] = [];
    for (const point of pts.slice(0, LIMITS.maxPointsPerStroke)) {
      if (!Array.isArray(point) || point.length < 2) continue;
      const [x, y] = point as unknown[];
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      points.push([round(clamp01(x)), round(clamp01(y))]);
    }
    if (points.length === 0 || total + points.length > LIMITS.maxTotalPoints) continue;
    total += points.length;
    const width = typeof w === 'number' && Number.isFinite(w) ? w : LIMITS.defaultWidth;
    result.push({ color, w: round(Math.min(LIMITS.maxWidth, Math.max(LIMITS.minWidth, width))), pts: points });
  }
  return result;
}

/** Position d'un pointeur dans un cadre de `width` × `height` pixels → coordonnées relatives bornées. */
export function toRelative(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }): [number, number] {
  if (rect.width <= 0 || rect.height <= 0) return [0, 0];
  return [round(clamp01((clientX - rect.left) / rect.width)), round(clamp01((clientY - rect.top) / rect.height))];
}

/** Allège un trait (supprime les points quasi alignés) : moins de données à envoyer, tracé identique à l'œil. */
export function simplifyStroke(points: [number, number][], tolerance = 0.0015): [number, number][] {
  if (points.length <= 2) return points;
  const out: [number, number][] = [points[0]!];
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = out[out.length - 1]!;
    const [x, y] = points[i]!;
    if (Math.hypot(x - px, y - py) >= tolerance) out.push(points[i]!);
  }
  out.push(points[points.length - 1]!);
  return out;
}
