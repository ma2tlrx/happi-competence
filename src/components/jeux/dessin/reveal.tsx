'use client';

import { Eye, EyeOff, Layers, SquareSplitHorizontal, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { IMAGES, colorsOf } from '@/lib/jeux/dessin/images';
import { DRAW_COLORS, type DrawColor } from '@/lib/jeux/dessin/palette';
import type { Stroke } from '@/lib/jeux/dessin/strokes';
import { cn } from '@/lib/utils';

import { ColorTag, ImageLayers, Plan, StrokeLayers } from './plan';

type Mode = 'cote' | 'superposition' | 'revelation';

const MODES: { id: Mode; label: string; icon: typeof Eye }[] = [
  { id: 'cote', label: 'Côte à côte', icon: SquareSplitHorizontal },
  { id: 'superposition', label: 'Superposition', icon: Layers },
  { id: 'revelation', label: 'Révélation couleur par couleur', icon: Sparkles },
];

/**
 * Fin de manche : l'image de référence et le dessin collectif, comparés de trois façons (côte à côte, superposition avec
 * curseur de transparence, révélation progressive couleur par couleur). Support de débriefing : aucun score de ressemblance.
 */
export function RevealView({
  imageId,
  strokes,
  colors,
  nicknames,
  size = 'md',
}: {
  imageId: string;
  /** Traits de chaque dessinateur (identifiant → traits). */
  strokes: Record<string, Stroke[]>;
  /** Couleurs de chaque dessinateur (identifiant → couleurs). */
  colors: Record<string, DrawColor[]>;
  nicknames: Record<string, string>;
  size?: 'md' | 'xl';
}) {
  const image = IMAGES.find((entry) => entry.id === imageId);
  const [mode, setMode] = useState<Mode>('cote');
  const [opacity, setOpacity] = useState(50);
  const [revealed, setRevealed] = useState(0);
  const all = useMemo(() => Object.values(strokes).flat(), [strokes]);
  if (!image) return null;
  const palette = colorsOf(image);
  const shown: readonly DrawColor[] = palette.slice(0, revealed);
  const drawingOf = (only?: readonly DrawColor[]) => all.filter((stroke) => !only || only.includes(stroke.color));

  return (
    <section aria-label="Révélation" className="space-y-5">
      <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Façon de comparer">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-lg border-2 px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300',
              mode === id ? 'border-orange-400 bg-orange-500 text-petrol-950' : 'border-white/20 bg-white/10 text-white hover:bg-white/20',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {mode === 'cote' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Figure title="Image de référence" subtitle={image.title} size={size}>
            <Plan label={`Image de référence : ${image.title}`}><ImageLayers image={image} /></Plan>
          </Figure>
          <Figure title="Dessin collectif" subtitle="Tous les dessinateurs réunis" size={size}>
            <Plan label="Dessin collectif"><StrokeLayers strokes={drawingOf()} /></Plan>
          </Figure>
        </div>
      ) : null}

      {mode === 'superposition' ? (
        <div className="mx-auto max-w-3xl space-y-3">
          <Figure title="Superposition" subtitle="Le dessin collectif passe sous l’image de référence transparente" size={size}>
            <Plan label="Superposition du dessin collectif et de l’image de référence">
              <StrokeLayers strokes={drawingOf()} />
              <g style={{ opacity: opacity / 100 }}><ImageLayers image={image} /></g>
            </Plan>
          </Figure>
          <label className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-3 text-sm font-semibold text-white">
            <span className="shrink-0">Dessin</span>
            <input
              type="range"
              min={0}
              max={100}
              value={opacity}
              onChange={(event) => setOpacity(Number(event.target.value))}
              aria-label="Transparence de l’image de référence"
              className="h-2 w-full accent-orange-500"
            />
            <span className="shrink-0">Référence</span>
            <span className="w-12 shrink-0 text-right tabular-nums text-white/70">{opacity} %</span>
          </label>
        </div>
      ) : null}

      {mode === 'revelation' ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Figure title="Image de référence" subtitle={revealed === 0 ? 'Rien n’est encore révélé' : `Couleurs révélées : ${shown.map((color) => DRAW_COLORS[color].label).join(', ')}`} size={size}>
              <Plan label="Image de référence, révélée couleur par couleur"><ImageLayers image={image} only={shown} /></Plan>
            </Figure>
            <Figure title="Dessin collectif" subtitle="Mêmes couleurs, côte à côte" size={size}>
              <Plan label="Dessin collectif, mêmes couleurs que l’image révélée"><StrokeLayers strokes={drawingOf(shown)} /></Plan>
            </Figure>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {palette.map((color, index) => (
              <span key={color} className={cn(index < revealed ? 'opacity-100' : 'opacity-40')}><ColorTag color={color} /></span>
            ))}
            <Button type="button" onClick={() => setRevealed((value) => Math.min(palette.length, value + 1))} disabled={revealed >= palette.length}>
              <Eye aria-hidden />
              Révéler la couleur suivante
            </Button>
            <Button type="button" variant="inverse" onClick={() => setRevealed(0)} disabled={revealed === 0}>
              <EyeOff aria-hidden />
              Tout cacher
            </Button>
          </div>
        </div>
      ) : null}

      <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-white/80" aria-label="Qui a dessiné quoi">
        {Object.entries(colors).map(([id, list]) => (
          <li key={id} className="flex items-center gap-2">
            <span className="font-semibold text-white">{nicknames[id] ?? 'Dessinateur'}</span>
            {list.map((color) => <ColorTag key={color} color={color} />)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Figure({ title, subtitle, size, children }: { title: string; subtitle?: string; size: 'md' | 'xl'; children: React.ReactNode }) {
  return (
    <figure className="rounded-xl border border-white/15 bg-white/[0.06] p-3">
      <figcaption className="mb-2 px-1">
        <span className={cn('block font-display font-semibold text-white', size === 'xl' ? 'text-xl' : 'text-base')}>{title}</span>
        {subtitle ? <span className="block text-sm text-white/65">{subtitle}</span> : null}
      </figcaption>
      {children}
    </figure>
  );
}
