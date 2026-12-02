'use client';

import { Eraser, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type PointerEvent as ReactPointerEvent, type Ref } from 'react';

import { Button } from '@/components/ui/button';
import { DRAW_COLORS, type DrawColor } from '@/lib/jeux/dessin/palette';
import { EMPTY_CLIENT_STATS, type ClientStats } from '@/lib/jeux/dessin/stats';
import { LIMITS, simplifyStroke, toRelative, type Stroke } from '@/lib/jeux/dessin/strokes';
import { cn } from '@/lib/utils';

import { StrokeLayers } from './plan';

export type CanvasHandle = { snapshot: () => { strokes: Stroke[]; stats: ClientStats } };

const WIDTHS = [
  { id: 'fin', label: 'Fin', w: 0.006 },
  { id: 'moyen', label: 'Moyen', w: 0.012 },
  { id: 'epais', label: 'Épais', w: 0.022 },
] as const;

/**
 * Feuille de dessin d'un dessinateur : souris, stylet ou doigt (Pointer Events). Les traits sont gardés en coordonnées
 * relatives au plan 4:3, donc identiques quelle que soit la taille de l'écran. Seules les couleurs imposées sont proposées.
 * Les gestes (retours en arrière, effacements, temps actif, pauses) sont comptés pour le débriefing de l'animateur.
 */
export function DrawingCanvas({
  colors,
  disabled,
  getNow,
  startedAt,
  onChange,
  handle,
}: {
  colors: readonly DrawColor[];
  disabled: boolean;
  /** Heure du serveur (alignée) : sert à mesurer le délai avant le premier trait et les pauses. */
  getNow: () => number;
  startedAt: number | null;
  /** Appelé à la fin de chaque trait, annulation ou effacement : le parent envoie régulièrement au serveur. */
  onChange?: () => void;
  handle?: Ref<CanvasHandle>;
}) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [live, setLive] = useState<Stroke | null>(null);
  const [chosen, setChosen] = useState<DrawColor>(colors[0]!);
  // La couleur active est toujours l'une des couleurs imposées (si la répartition change, on retombe sur la première).
  const color = colors.includes(chosen) ? chosen : colors[0]!;
  const setColor = setChosen;
  const [width, setWidth] = useState<(typeof WIDTHS)[number]['id']>('moyen');
  const svg = useRef<SVGSVGElement>(null);
  const stats = useRef<ClientStats>({ ...EMPTY_CLIENT_STATS });
  const strokesRef = useRef<Stroke[]>([]);
  const lastUp = useRef<number | null>(null);
  const downAt = useRef<number | null>(null);
  const pointer = useRef<number | null>(null);
  const liveRef = useRef<Stroke | null>(null);

  const commit = useCallback((next: Stroke[]) => {
    strokesRef.current = next;
    setStrokes(next);
    onChange?.();
  }, [onChange]);

  useImperativeHandle(handle, () => ({ snapshot: () => ({ strokes: strokesRef.current, stats: { ...stats.current } }) }), []);

  const point = (event: ReactPointerEvent<SVGSVGElement>) => toRelative(event.clientX, event.clientY, svg.current!.getBoundingClientRect());

  function onDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (disabled || pointer.current !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if (strokesRef.current.length >= LIMITS.maxStrokes) return;
    event.preventDefault();
    svg.current?.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    const now = getNow();
    downAt.current = now;
    if (stats.current.firstStrokeMs === null && startedAt !== null) stats.current.firstStrokeMs = Math.max(0, now - startedAt);
    const pause = lastUp.current !== null ? now - lastUp.current : startedAt !== null && stats.current.strokesDrawn === 0 ? now - startedAt : 0;
    if (pause > stats.current.longestPauseMs) stats.current.longestPauseMs = Math.round(pause);
    liveRef.current = { color, w: WIDTHS.find((entry) => entry.id === width)!.w, pts: [point(event)] };
    setLive(liveRef.current);
  }

  function onMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (pointer.current !== event.pointerId) return;
    const current = liveRef.current;
    if (!current || current.pts.length >= LIMITS.maxPointsPerStroke) return;
    liveRef.current = { ...current, pts: [...current.pts, point(event)] };
    setLive(liveRef.current);
  }

  function end(event: ReactPointerEvent<SVGSVGElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    const now = getNow();
    if (downAt.current !== null) stats.current.activeMs += Math.max(0, Math.round(now - downAt.current));
    downAt.current = null;
    lastUp.current = now;
    const finished = liveRef.current;
    liveRef.current = null;
    setLive(null);
    if (finished) {
      stats.current.strokesDrawn += 1;
      commit([...strokesRef.current, { ...finished, pts: simplifyStroke(finished.pts) }]);
    }
  }

  const undo = useCallback(() => {
    if (disabled || strokesRef.current.length === 0) return;
    stats.current.undos += 1;
    commit(strokesRef.current.slice(0, -1));
  }, [commit, disabled]);

  function clearAll() {
    if (disabled || strokesRef.current.length === 0) return;
    stats.current.clears += 1;
    commit([]);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <div className="mx-auto min-w-0 flex-1" style={{ maxWidth: 'max(28rem, calc((100dvh - 17rem) * 4 / 3))' }}>
        <svg
          ref={svg}
          viewBox="0 0 400 300"
          role="img"
          aria-label="Feuille de dessin"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={end}
          onPointerCancel={end}
          className={cn('block aspect-[4/3] w-full touch-none rounded-lg bg-white shadow-lg ring-2 ring-white/20 select-none', disabled ? 'cursor-not-allowed opacity-80' : 'cursor-crosshair')}
        >
          <rect width="400" height="300" fill="#fff" />
          <StrokeLayers strokes={strokes} />
          {live ? <StrokeLayers strokes={[live]} /> : null}
        </svg>
      </div>
      <div className="flex shrink-0 flex-col gap-4 rounded-xl border border-white/15 bg-white/[0.06] p-4 lg:w-72">
        <fieldset>
          <legend className="text-sm font-semibold text-white/80">{colors.length > 1 ? 'Vos couleurs' : 'Votre couleur'}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {colors.map((entry) => (
              <button
                key={entry}
                type="button"
                onClick={() => setColor(entry)}
                aria-pressed={color === entry}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 rounded-lg border-2 bg-white px-3 text-sm font-semibold text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300',
                  color === entry ? 'border-orange-500' : 'border-transparent hover:border-white/60',
                )}
              >
                <span aria-hidden className="size-5 rounded-full ring-2 ring-petrol-900/20" style={{ backgroundColor: DRAW_COLORS[entry].hex }} />
                {DRAW_COLORS[entry].label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold text-white/80">Épaisseur du trait</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {WIDTHS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setWidth(entry.id)}
                aria-pressed={width === entry.id}
                className={cn(
                  'min-h-11 rounded-lg border-2 bg-white/10 px-2 text-sm font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300',
                  width === entry.id ? 'border-orange-400 bg-white/20' : 'border-transparent hover:bg-white/15',
                )}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-2">
          <Button type="button" variant="inverse" onClick={undo} disabled={disabled || strokes.length === 0}>
            <Undo2 aria-hidden />
            Annuler le dernier trait
          </Button>
          <Button type="button" variant="inverse" onClick={clearAll} disabled={disabled || strokes.length === 0}>
            <Eraser aria-hidden />
            Tout effacer
          </Button>
          <p className="text-xs text-white/60">Raccourci : Ctrl + Z annule le dernier trait.</p>
        </div>
      </div>
    </div>
  );
}
