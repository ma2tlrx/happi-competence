import { IMAGES, type DrawImage, type Shape } from './images';
import { CANVAS, DRAW_COLORS, type DrawColor } from './palette';

/** Une forme en élément SVG (chaîne). Les valeurs sont toutes numériques : rien d'injectable. */
export function shapeToSvg(shape: Shape, fill: string): string {
  switch (shape.t) {
    case 'rect': return `<rect x="${shape.x}" y="${shape.y}" width="${shape.w}" height="${shape.h}" fill="${fill}"/>`;
    case 'circle': return `<circle cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" fill="${fill}"/>`;
    case 'ellipse': return `<ellipse cx="${shape.cx}" cy="${shape.cy}" rx="${shape.rx}" ry="${shape.ry}" fill="${fill}"/>`;
    case 'poly': return `<polygon points="${shape.pts.map(([x, y]) => `${x},${y}`).join(' ')}" fill="${fill}"/>`;
    case 'line': return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" stroke="${fill}" stroke-width="${shape.w}" stroke-linecap="round"/>`;
  }
}

/** Contenu SVG (sans balise <svg>) d'une image, éventuellement limité à certaines couleurs. */
export function imageInnerSvg(image: DrawImage, only?: readonly DrawColor[]): string {
  return image.layers
    .filter((layer) => !only || only.includes(layer.color))
    .map((layer) => `<g data-color="${layer.color}">${layer.shapes.map((shape) => shapeToSvg(shape, DRAW_COLORS[layer.color].hex)).join('')}</g>`)
    .join('');
}

/** Image complète en SVG autonome (aperçus, tests). */
export function imageToSvg(image: DrawImage, only?: readonly DrawColor[]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS.width} ${CANVAS.height}" width="${CANVAS.width}" height="${CANVAS.height}"><rect width="${CANVAS.width}" height="${CANVAS.height}" fill="#fff"/>${imageInnerSvg(image, only)}</svg>`;
}

export { IMAGES };
