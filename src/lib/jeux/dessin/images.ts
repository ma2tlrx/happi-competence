import { CANVAS, type DrawColor } from './palette';

/**
 * Bibliothèque des images de référence : des compositions géométriques, un calque par couleur.
 * Le plan fait 400 × 300 unités (voir palette.ts). Pour ajouter une image, ajouter une entrée à IMAGES
 * (le test `images.test.ts` vérifie l'unicité, les bornes et la progression de difficulté).
 *
 * Les niveaux varient selon le nombre d'éléments, la complexité des formes, les proportions, les positions
 * relatives, les chevauchements et les détails.
 */
export type Shape =
  | { t: 'rect'; x: number; y: number; w: number; h: number }
  | { t: 'circle'; cx: number; cy: number; r: number }
  | { t: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { t: 'poly'; pts: [number, number][] }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; w: number };

export type Layer = { color: DrawColor; shapes: Shape[] };
export type Difficulty = 'facile' | 'moyen' | 'difficile';
export type DrawImage = { id: string; title: string; difficulty: Difficulty; layers: Layer[] };

export const DIFFICULTIES: Record<Difficulty, { label: string; hint: string }> = {
  facile: { label: 'Facile', hint: '3 à 4 formes simples, peu de chevauchements.' },
  moyen: { label: 'Moyen', hint: '5 à 10 éléments, quelques chevauchements et proportions à respecter.' },
  difficile: { label: 'Difficile', hint: 'Plus de 10 éléments, positions relatives et détails précis.' },
};

const rect = (x: number, y: number, w: number, h: number): Shape => ({ t: 'rect', x, y, w, h });
const circle = (cx: number, cy: number, r: number): Shape => ({ t: 'circle', cx, cy, r });
const ellipse = (cx: number, cy: number, rx: number, ry: number): Shape => ({ t: 'ellipse', cx, cy, rx, ry });
const poly = (...pts: [number, number][]): Shape => ({ t: 'poly', pts });
const line = (x1: number, y1: number, x2: number, y2: number, w = 6): Shape => ({ t: 'line', x1, y1, x2, y2, w });
const layer = (color: DrawColor, ...shapes: Shape[]): Layer => ({ color, shapes });

export const IMAGES: DrawImage[] = [
  // ── Facile ──────────────────────────────────────────────────────────────
  { id: 'trois-formes', title: 'Trois formes', difficulty: 'facile', layers: [
    layer('rouge', circle(90, 150, 55)),
    layer('bleu', rect(155, 105, 90, 90)),
    layer('jaune', poly([320, 95], [375, 205], [265, 205])),
  ] },
  { id: 'maison-simple', title: 'La maison', difficulty: 'facile', layers: [
    layer('bleu', rect(110, 130, 180, 130)),
    layer('rouge', poly([90, 130], [200, 50], [310, 130])),
    layer('jaune', rect(175, 190, 50, 70)),
  ] },
  { id: 'soleil-colline', title: 'Soleil et colline', difficulty: 'facile', layers: [
    layer('jaune', circle(310, 75, 42)),
    layer('vert', ellipse(150, 310, 230, 110)),
    layer('bleu', ellipse(90, 60, 55, 22)),
  ] },
  { id: 'drapeau', title: 'Le drapeau', difficulty: 'facile', layers: [
    layer('bleu', rect(40, 60, 107, 180)),
    layer('jaune', rect(147, 60, 106, 180)),
    layer('rouge', rect(253, 60, 107, 180)),
  ] },
  { id: 'bonhomme', title: 'Le bonhomme', difficulty: 'facile', layers: [
    layer('rouge', circle(200, 70, 40)),
    layer('bleu', rect(165, 115, 70, 100)),
    layer('jaune', line(165, 130, 110, 190, 10), line(235, 130, 290, 190, 10), line(185, 215, 165, 275, 10), line(215, 215, 235, 275, 10)),
  ] },
  { id: 'fusee', title: 'La fusée', difficulty: 'facile', layers: [
    layer('rouge', poly([200, 25], [240, 100], [160, 100])),
    layer('bleu', rect(160, 100, 80, 120)),
    layer('jaune', poly([170, 220], [230, 220], [200, 285])),
  ] },
  { id: 'cible', title: 'La cible', difficulty: 'facile', layers: [
    layer('rouge', circle(200, 150, 115)),
    layer('jaune', circle(200, 150, 75)),
    layer('bleu', circle(200, 150, 35)),
  ] },
  { id: 'sapin', title: 'Le sapin', difficulty: 'facile', layers: [
    layer('vert', poly([200, 30], [290, 170], [110, 170]), poly([200, 110], [310, 240], [90, 240])),
    layer('rouge', rect(185, 240, 30, 45)),
    layer('jaune', circle(200, 22, 14)),
  ] },

  // ── Moyen ───────────────────────────────────────────────────────────────
  { id: 'bateau', title: 'Le bateau sur la mer', difficulty: 'moyen', layers: [
    layer('bleu', rect(0, 200, 400, 100)),
    layer('rouge', poly([110, 175], [290, 175], [260, 215], [140, 215]), line(200, 40, 200, 175, 7)),
    layer('jaune', poly([208, 45], [208, 168], [290, 168])),
  ] },
  { id: 'montagnes', title: 'Les montagnes', difficulty: 'moyen', layers: [
    layer('bleu', poly([20, 260], [150, 80], [280, 260])),
    layer('vert', poly([200, 260], [300, 150], [390, 260])),
    layer('jaune', circle(330, 60, 32)),
    layer('rouge', line(150, 80, 150, 40, 5), poly([150, 40], [190, 55], [150, 70])),
  ] },
  { id: 'ville', title: 'La ville', difficulty: 'moyen', layers: [
    layer('bleu', rect(30, 120, 70, 160), rect(260, 90, 80, 190)),
    layer('rouge', rect(110, 160, 70, 120), rect(350, 150, 40, 130)),
    layer('jaune', rect(190, 60, 60, 220), circle(70, 60, 22)),
  ] },
  { id: 'arbre-maison', title: 'L’arbre et la maison', difficulty: 'moyen', layers: [
    layer('vert', circle(95, 130, 55), circle(60, 165, 40), circle(130, 165, 40)),
    layer('rouge', rect(85, 190, 20, 70), rect(240, 150, 120, 100), poly([230, 150], [300, 100], [370, 150])),
    layer('bleu', rect(280, 190, 40, 60)),
    layer('jaune', circle(350, 45, 28)),
  ] },
  { id: 'poisson', title: 'Le poisson', difficulty: 'moyen', layers: [
    layer('bleu', ellipse(180, 150, 110, 65)),
    layer('rouge', poly([280, 150], [360, 95], [360, 205])),
    layer('jaune', poly([150, 90], [200, 40], [230, 95]), circle(120, 135, 12)),
  ] },
  { id: 'voiture', title: 'La voiture', difficulty: 'moyen', layers: [
    layer('rouge', rect(50, 150, 300, 70), poly([110, 150], [145, 100], [255, 100], [290, 150])),
    layer('bleu', poly([125, 150], [152, 110], [195, 110], [195, 150]), poly([205, 150], [205, 110], [248, 110], [272, 150])),
    layer('jaune', circle(115, 225, 32), circle(285, 225, 32)),
  ] },
  { id: 'fleur', title: 'La fleur', difficulty: 'moyen', layers: [
    layer('rouge', circle(200, 48, 26), circle(245, 74, 26), circle(245, 126, 26), circle(200, 152, 26), circle(155, 126, 26), circle(155, 74, 26)),
    layer('jaune', circle(200, 100, 30)),
    layer('vert', line(200, 130, 200, 285, 9), ellipse(150, 225, 38, 16), ellipse(250, 200, 38, 16)),
  ] },
  { id: 'camion', title: 'Le camion', difficulty: 'moyen', layers: [
    layer('bleu', rect(40, 90, 200, 110)),
    layer('rouge', rect(250, 130, 100, 70), poly([260, 130], [290, 95], [340, 95], [350, 130])),
    layer('jaune', circle(90, 212, 28), circle(185, 212, 28), circle(300, 212, 28), rect(318, 140, 24, 22)),
  ] },

  // ── Difficile ───────────────────────────────────────────────────────────
  { id: 'paysage-complet', title: 'Le paysage complet', difficulty: 'difficile', layers: [
    layer('bleu', rect(0, 205, 400, 95), poly([0, 205], [110, 70], [220, 205])),
    layer('vert', poly([150, 205], [260, 100], [370, 205]), circle(330, 232, 28), rect(325, 245, 10, 35)),
    layer('rouge', rect(40, 215, 70, 50), poly([32, 215], [75, 180], [118, 215]), poly([185, 262], [265, 262], [250, 282], [200, 282])),
    layer('jaune', circle(340, 45, 30), poly([230, 225], [230, 259], [262, 259]), rect(60, 235, 14, 30)),
  ] },
  { id: 'chateau', title: 'Le château', difficulty: 'difficile', layers: [
    layer('bleu', rect(120, 120, 160, 150), rect(70, 90, 50, 180), rect(280, 90, 50, 180)),
    layer('rouge', rect(70, 72, 14, 18), rect(88, 72, 14, 18), rect(106, 72, 14, 18), rect(280, 72, 14, 18), rect(298, 72, 14, 18), rect(316, 72, 14, 18), rect(120, 102, 20, 18), rect(180, 102, 40, 18), rect(260, 102, 20, 18)),
    layer('jaune', rect(180, 215, 40, 55), circle(200, 215, 20), rect(145, 150, 20, 30), rect(235, 150, 20, 30), rect(88, 130, 14, 28), rect(298, 130, 14, 28)),
    layer('vert', rect(0, 270, 400, 30)),
  ] },
  { id: 'robot', title: 'Le robot', difficulty: 'difficile', layers: [
    layer('bleu', rect(140, 100, 120, 110), rect(165, 40, 70, 50)),
    layer('rouge', circle(185, 65, 10), circle(215, 65, 10), rect(180, 150, 40, 30), line(200, 40, 200, 18, 5), circle(200, 12, 7)),
    layer('jaune', rect(80, 105, 50, 18), rect(270, 105, 50, 18), rect(150, 215, 35, 60), rect(215, 215, 35, 60), rect(130, 123, 10, 40), rect(260, 123, 10, 40)),
  ] },
  { id: 'train', title: 'Le train', difficulty: 'difficile', layers: [
    layer('rouge', rect(30, 130, 130, 90), rect(30, 100, 50, 30), rect(175, 150, 90, 70), rect(280, 150, 90, 70)),
    layer('bleu', rect(100, 100, 22, 30), rect(42, 115, 22, 18), rect(190, 165, 25, 22), rect(225, 165, 25, 22), rect(295, 165, 25, 22), rect(330, 165, 25, 22), rect(10, 250, 380, 10)),
    layer('jaune', circle(60, 228, 20), circle(130, 228, 20), circle(205, 228, 20), circle(240, 228, 20), circle(310, 228, 20), circle(345, 228, 20), line(160, 200, 175, 200, 6), line(265, 200, 280, 200, 6)),
  ] },
];

export function imageById(id: string): DrawImage | undefined {
  return IMAGES.find((image) => image.id === id);
}

/** Couleurs présentes dans une image, dans l'ordre des calques (sans doublon). */
export function colorsOf(image: DrawImage): DrawColor[] {
  return [...new Set(image.layers.map((entry) => entry.color))];
}

export function shapeCount(image: DrawImage): number {
  return image.layers.reduce((total, entry) => total + entry.shapes.length, 0);
}

/** Les formes restent dans le plan de travail ; seules des formes volontairement coupées par un bord (colline, mer) le dépassent un peu. */
export function shapeInBounds(shape: Shape, margin = 120): boolean {
  const within = (x: number, y: number) => x >= -margin && x <= CANVAS.width + margin && y >= -margin && y <= CANVAS.height + margin;
  switch (shape.t) {
    case 'rect': return within(shape.x, shape.y) && within(shape.x + shape.w, shape.y + shape.h);
    case 'circle': return within(shape.cx - shape.r, shape.cy - shape.r) && within(shape.cx + shape.r, shape.cy + shape.r);
    case 'ellipse': return within(shape.cx - shape.rx, shape.cy - shape.ry) && within(shape.cx + shape.rx, shape.cy + shape.ry);
    case 'poly': return shape.pts.length >= 3 && shape.pts.every(([x, y]) => within(x, y));
    case 'line': return within(shape.x1, shape.y1) && within(shape.x2, shape.y2) && shape.w > 0;
  }
}
