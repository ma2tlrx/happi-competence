'use client';

import { Check, Shuffle } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { assignColors } from '@/lib/jeux/dessin/engine';
import { IMAGES, colorsOf } from '@/lib/jeux/dessin/images';
import { DRAW_COLORS, type DrawColor } from '@/lib/jeux/dessin/palette';
import { cn } from '@/lib/utils';

import { ColorTag } from './plan';

/**
 * Écran du COMMUNICANT : il voit l'image et choisit qui dessine quelle couleur. Chaque dessinateur doit avoir au moins une
 * couleur, chaque couleur de l'image est donnée à un seul dessinateur. Le chronomètre démarre à la validation.
 */
export function AssignColors({
  imageId,
  drawers,
  busy,
  onValidate,
}: {
  imageId: string;
  drawers: { id: string; nickname: string }[];
  busy: boolean;
  onValidate: (assignment: Record<string, DrawColor[]>, reassignments: number) => void;
}) {
  const image = IMAGES.find((entry) => entry.id === imageId);
  const palette = useMemo(() => (image ? colorsOf(image) : []), [image]);
  const initial = useMemo(() => {
    const auto = assignColors(palette, drawers.map((drawer) => drawer.id));
    const map: Partial<Record<DrawColor, string>> = {};
    Object.entries(auto).forEach(([id, list]) => list.forEach((color) => { map[color] = id; }));
    return map;
  }, [palette, drawers]);
  const [owner, setOwner] = useState<Partial<Record<DrawColor, string>>>(initial);
  const changes = useRef(0);

  const drawerIds = drawers.map((drawer) => drawer.id);
  const missing = drawers.filter((drawer) => !palette.some((color) => owner[color] === drawer.id));
  const valid = missing.length === 0 && palette.every((color) => owner[color] && drawerIds.includes(owner[color]!));

  function choose(color: DrawColor, id: string) {
    if (owner[color] === id) return;
    changes.current += 1;
    setOwner((current) => ({ ...current, [color]: id }));
  }

  function shuffle() {
    const ids = [...drawerIds].sort(() => Math.random() - 0.5);
    const auto = assignColors(palette, ids);
    const map: Partial<Record<DrawColor, string>> = {};
    Object.entries(auto).forEach(([id, list]) => list.forEach((color) => { map[color] = id; }));
    changes.current += 1;
    setOwner(map);
  }

  function validate() {
    const assignment: Record<string, DrawColor[]> = {};
    drawerIds.forEach((id) => { assignment[id] = []; });
    palette.forEach((color) => assignment[owner[color]!]!.push(color));
    onValidate(assignment, changes.current);
  }

  return (
    <section aria-labelledby="repartition" className="rounded-xl bg-white p-5 text-ink shadow-lg">
      <h2 id="repartition" className="font-display text-xl font-semibold">Qui dessine quelle couleur ?</h2>
      <p className="mt-1 text-[0.9375rem] text-ink-muted">
        Choisissez, pour chaque couleur de l’image, le dessinateur qui l’utilisera. Chacun doit avoir au moins une couleur. Le temps ne démarre qu’à votre validation.
      </p>
      <ul className="mt-4 space-y-3">
        {palette.map((color) => (
          <li key={color} className="flex flex-col gap-2 rounded-lg border border-line p-3 sm:flex-row sm:items-center">
            <span className="sm:w-40"><ColorTag color={color} className="border border-line" /></span>
            <div role="radiogroup" aria-label={`Dessinateur de la couleur ${DRAW_COLORS[color].label}`} className="flex flex-wrap gap-2">
              {drawers.map((drawer) => {
                const active = owner[color] === drawer.id;
                return (
                  <button
                    key={drawer.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => choose(color, drawer.id)}
                    className={cn(
                      'min-h-11 rounded-lg border-2 px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500',
                      active ? 'border-orange-500 bg-orange-50 text-ink' : 'border-line bg-white text-ink-muted hover:border-petrol-300',
                    )}
                  >
                    {drawer.nickname}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      {missing.length > 0 ? (
        <p role="alert" className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm font-semibold text-ink">
          Il manque une couleur pour : {missing.map((drawer) => drawer.nickname).join(', ')}.
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="button" size="lg" onClick={validate} disabled={!valid} loading={busy}>
          <Check aria-hidden />
          Valider et lancer le dessin
        </Button>
        <Button type="button" variant="outline" onClick={shuffle} disabled={busy}>
          <Shuffle aria-hidden />
          Répartir au hasard
        </Button>
      </div>
    </section>
  );
}
