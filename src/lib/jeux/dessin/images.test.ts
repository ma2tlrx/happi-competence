import { describe, expect, it } from 'vitest';

import { IMAGES, colorsOf, imageById, shapeCount, shapeInBounds } from './images';
import { DRAW_COLORS } from './palette';
import { imageToSvg } from './render';

describe('bibliothèque d’images', () => {
  it('contient 20 images : 8 faciles, 8 moyennes, 4 difficiles', () => {
    expect(IMAGES).toHaveLength(20);
    const count = (level: string) => IMAGES.filter((image) => image.difficulty === level).length;
    expect([count('facile'), count('moyen'), count('difficile')]).toEqual([8, 8, 4]);
  });

  it('a des identifiants et des titres uniques', () => {
    expect(new Set(IMAGES.map((image) => image.id)).size).toBe(IMAGES.length);
    expect(new Set(IMAGES.map((image) => image.title)).size).toBe(IMAGES.length);
    expect(imageById('cible')?.title).toBe('La cible');
    expect(imageById('inconnue')).toBeUndefined();
  });

  it('garde toutes les formes dans le plan, avec au moins 3 couleurs bien distinctes et connues', () => {
    for (const image of IMAGES) {
      const colors = colorsOf(image);
      expect(colors.length, image.id).toBeGreaterThanOrEqual(3);
      colors.forEach((color) => expect(DRAW_COLORS[color], `${image.id} ${color}`).toBeDefined());
      for (const layer of image.layers) {
        expect(layer.shapes.length, `${image.id} ${layer.color}`).toBeGreaterThan(0);
        layer.shapes.forEach((shape) => expect(shapeInBounds(shape), `${image.id} ${JSON.stringify(shape)}`).toBe(true));
      }
      // Un seul calque par couleur : la révélation se fait couleur par couleur.
      expect(new Set(image.layers.map((layer) => layer.color)).size).toBe(image.layers.length);
    }
  });

  it('devient plus riche en éléments à mesure que la difficulté monte', () => {
    const average = (level: string) => {
      const list = IMAGES.filter((image) => image.difficulty === level);
      return list.reduce((total, image) => total + shapeCount(image), 0) / list.length;
    };
    expect(average('facile')).toBeLessThan(average('moyen'));
    expect(average('moyen')).toBeLessThan(average('difficile'));
  });

  it('se rend en SVG sans contenu inattendu', () => {
    for (const image of IMAGES) {
      const svg = imageToSvg(image);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).not.toMatch(/NaN|undefined|script/);
    }
    // Un calque seul : seule cette couleur apparaît.
    const only = imageToSvg(imageById('drapeau')!, ['rouge']);
    expect(only).toContain(DRAW_COLORS.rouge.hex);
    expect(only).not.toContain(DRAW_COLORS.bleu.hex);
  });
});
