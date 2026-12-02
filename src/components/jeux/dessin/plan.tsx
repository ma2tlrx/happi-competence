import { IMAGES, type DrawImage, type Shape } from '@/lib/jeux/dessin/images';
import { CANVAS, DRAW_COLORS, type DrawColor } from '@/lib/jeux/dessin/palette';
import type { Stroke } from '@/lib/jeux/dessin/strokes';
import { cn } from '@/lib/utils';

/** Une forme de la bibliothèque, en élément SVG. */
function ShapeEl({ shape, color }: { shape: Shape; color: string }) {
  switch (shape.t) {
    case 'rect': return <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} fill={color} />;
    case 'circle': return <circle cx={shape.cx} cy={shape.cy} r={shape.r} fill={color} />;
    case 'ellipse': return <ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} fill={color} />;
    case 'poly': return <polygon points={shape.pts.map(([x, y]) => `${x},${y}`).join(' ')} fill={color} />;
    case 'line': return <line x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} stroke={color} strokeWidth={shape.w} strokeLinecap="round" />;
  }
}

/** Calques d'une image de référence (limités à certaines couleurs si `only` est fourni). */
export function ImageLayers({ image, only }: { image: DrawImage; only?: readonly DrawColor[] }) {
  return (
    <>
      {image.layers
        .filter((layer) => !only || only.includes(layer.color))
        .map((layer) => (
          <g key={layer.color} data-color={layer.color}>
            {layer.shapes.map((shape, index) => <ShapeEl key={index} shape={shape} color={DRAW_COLORS[layer.color].hex} />)}
          </g>
        ))}
    </>
  );
}

/** Traits de dessinateurs en SVG : coordonnées relatives (0 à 1) ramenées au plan 400 × 300. */
export function StrokeLayers({ strokes }: { strokes: readonly Stroke[] }) {
  return (
    <>
      {strokes.map((stroke, index) => {
        const color = DRAW_COLORS[stroke.color].hex;
        const width = stroke.w * CANVAS.width;
        const points = stroke.pts.map(([x, y]) => [x * CANVAS.width, y * CANVAS.height] as const);
        if (points.length === 1) return <circle key={index} cx={points[0]![0]} cy={points[0]![1]} r={width / 2} fill={color} />;
        return <polyline key={index} points={points.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />;
      })}
    </>
  );
}

/** Plan de travail 4:3 : feuille blanche commune à tous les écrans. */
export function Plan({ children, className, label }: { children?: React.ReactNode; className?: string; label?: string }) {
  return (
    <svg viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`} role="img" aria-label={label} className={cn('block aspect-[4/3] w-full rounded-lg bg-white', className)}>
      <rect width={CANVAS.width} height={CANVAS.height} fill="#fff" />
      {children}
    </svg>
  );
}

export function ReferenceImage({ imageId, only, className, label }: { imageId: string; only?: readonly DrawColor[]; className?: string; label?: string }) {
  const image = IMAGES.find((entry) => entry.id === imageId);
  if (!image) return null;
  return (
    <Plan className={className} label={label ?? `Image de référence : ${image.title}`}>
      <ImageLayers image={image} only={only} />
    </Plan>
  );
}

/** Pastille de couleur avec son nom (jamais la couleur seule : lisible aussi sans la distinguer). */
export function ColorTag({ color, className }: { color: DrawColor; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm font-semibold text-ink', className)}>
      <span aria-hidden className="size-4 rounded-full ring-2 ring-petrol-900/20" style={{ backgroundColor: DRAW_COLORS[color].hex }} />
      {DRAW_COLORS[color].label}
    </span>
  );
}

/** Bandeau de connexion instable : l'écran garde le dernier état connu et se remet à jour dès que la connexion revient. */
export function StaleBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-center gap-3 rounded-lg border border-orange-300/60 bg-orange-500/15 px-4 py-2 text-sm font-semibold text-orange-100">
      <span>Connexion instable : cet écran peut être en retard sur la partie.</span>
      <button type="button" onClick={onRetry} className="min-h-9 rounded-md border border-orange-200/60 px-3 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-200">
        Actualiser
      </button>
    </div>
  );
}
