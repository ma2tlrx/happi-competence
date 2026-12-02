/**
 * Jeu « Communication par dessin » : couleurs de dessin et plan de travail.
 *
 * Le plan est toujours en 4:3 (400 × 300 unités). Les traits des dessinateurs sont enregistrés en
 * coordonnées relatives (0 à 1) : un trait fait sur un téléphone se superpose exactement à celui d'une
 * tablette, quelle que soit la taille de l'écran. Les couleurs sont choisies bien distinctes entre elles
 * (y compris pour les daltoniens : rouge/bleu/jaune/vert vif sans orange, qui est la couleur de l'interface).
 */
export const DRAW_COLORS = {
  rouge: { label: 'Rouge', hex: '#D93025' },
  bleu: { label: 'Bleu', hex: '#1A66D6' },
  jaune: { label: 'Jaune', hex: '#F5B400' },
  vert: { label: 'Vert', hex: '#1E9E5A' },
} as const;

export type DrawColor = keyof typeof DRAW_COLORS;
export const DRAW_COLOR_KEYS = Object.keys(DRAW_COLORS) as DrawColor[];

/** Plan de travail commun à tous les écrans (rapport 4:3). */
export const CANVAS = { width: 400, height: 300 } as const;

export function isDrawColor(value: unknown): value is DrawColor {
  return typeof value === 'string' && Object.hasOwn(DRAW_COLORS, value);
}
