import { DRAW_COLOR_KEYS, type DrawColor } from './palette';
import type { Stroke } from './strokes';

/**
 * Indicateurs d'observation (KPI) d'une manche, pour nourrir le débriefing et le profil d'un participant.
 * Ils décrivent ce qui s'est passé ; ils ne mesurent ni une compétence ni la « qualité » du dessin.
 *
 * Deux sources, à ne pas confondre :
 *  - calculés par le serveur à partir des traits reçus et de l'horloge du serveur (fiables) ;
 *  - déclarés par l'écran du joueur (annulations, effacements, temps actif…) : indicatifs, nettoyés et bornés ici.
 */
export type ClientStats = {
  /** Traits tracés au total, y compris ceux annulés ou effacés ensuite. */
  strokesDrawn: number;
  /** Retours en arrière (annuler le dernier trait). */
  undos: number;
  /** « Tout effacer ». */
  clears: number;
  /** Temps passé le stylo posé (bouton enfoncé), en ms. */
  activeMs: number;
  /** Délai entre le début du dessin et le premier trait, en ms (nul : aucun trait). */
  firstStrokeMs: number | null;
  /** Plus longue pause entre deux traits, en ms. */
  longestPauseMs: number;
};

export const EMPTY_CLIENT_STATS: ClientStats = { strokesDrawn: 0, undos: 0, clears: 0, activeMs: 0, firstStrokeMs: null, longestPauseMs: 0 };

const MAX_COUNT = 5000;
const MAX_MS = 3_600_000;

function bounded(value: unknown, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : 0;
}

/** Nettoie ce que l'écran déclare : entiers bornés, rien d'autre n'est gardé. */
export function sanitizeClientStats(raw: unknown): ClientStats {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_CLIENT_STATS };
  const value = raw as Record<string, unknown>;
  return {
    strokesDrawn: bounded(value.strokesDrawn, MAX_COUNT),
    undos: bounded(value.undos, MAX_COUNT),
    clears: bounded(value.clears, MAX_COUNT),
    activeMs: bounded(value.activeMs, MAX_MS),
    firstStrokeMs: value.firstStrokeMs === null || value.firstStrokeMs === undefined ? null : bounded(value.firstStrokeMs, MAX_MS),
    longestPauseMs: bounded(value.longestPauseMs, MAX_MS),
  };
}

const GRID = { cols: 20, rows: 15 } as const;
const ASPECT = 0.75; // le plan est en 4:3 : une unité verticale vaut 0,75 unité horizontale

/** Indicateurs tirés des traits eux-mêmes (calculés par le serveur). */
export type StrokeKpis = {
  /** Traits conservés à la fin. */
  strokes: number;
  points: number;
  /** Longueur totale tracée, en largeurs de plan (1 = toute la largeur). */
  ink: number;
  /** Nombre de traits par couleur. */
  perColor: Partial<Record<DrawColor, number>>;
  /** Part du plan touchée par le dessin (grille 20 × 15), de 0 à 1. */
  coverage: number;
};

export function strokeKpis(strokes: readonly Stroke[]): StrokeKpis {
  const cells = new Set<number>();
  const mark = (x: number, y: number) => {
    const col = Math.min(GRID.cols - 1, Math.floor(x * GRID.cols));
    const row = Math.min(GRID.rows - 1, Math.floor(y * GRID.rows));
    cells.add(row * GRID.cols + col);
  };
  let ink = 0;
  let points = 0;
  const perColor: Partial<Record<DrawColor, number>> = {};
  for (const stroke of strokes) {
    points += stroke.pts.length;
    perColor[stroke.color] = (perColor[stroke.color] ?? 0) + 1;
    stroke.pts.forEach(([x, y], index) => {
      mark(x, y);
      if (index === 0) return;
      const [px, py] = stroke.pts[index - 1]!;
      const length = Math.hypot(x - px, (y - py) * ASPECT);
      ink += length;
      // Les segments longs traversent des cases sans point : on les échantillonne.
      const steps = Math.min(60, Math.ceil(length / 0.01));
      for (let step = 1; step < steps; step += 1) mark(px + ((x - px) * step) / steps, py + ((y - py) * step) / steps);
    });
  }
  return {
    strokes: strokes.length,
    points,
    ink: Math.round(ink * 100) / 100,
    perColor,
    coverage: Math.round((cells.size / (GRID.cols * GRID.rows)) * 1000) / 1000,
  };
}

/** Indicateurs complets d'un dessinateur sur une manche. */
export type DrawerKpis = {
  role: 'drawer';
  colors: DrawColor[];
  fromStrokes: StrokeKpis;
  /** Déclarés par l'écran (indicatifs). */
  reported: ClientStats;
  /** Temps entre le début du dessin et l'envoi final (horloge du serveur) ; nul si pas d'envoi final. */
  submittedAfterMs: number | null;
  /** Part du temps passée le stylo posé, de 0 à 1 (nul si le temps n'est pas connu). */
  activeShare: number | null;
  /** Part des traits annulés ou effacés : (tracés − conservés) / tracés ; nul si aucun trait. */
  revisionShare: number | null;
};

/** Indicateurs du communicant sur une manche. */
export type CommunicatorKpis = {
  role: 'communicant';
  /** Temps entre l'affichage de l'image et la validation des couleurs, en ms (horloge du serveur). */
  assignMs: number | null;
  /** Nombre de fois où il a modifié la répartition avant de valider (déclaré par l'écran). */
  reassignments: number;
  /** Durée réelle du dessin (du début à la révélation), en ms. */
  drawingMs: number | null;
};

export type PlayerKpis = DrawerKpis | CommunicatorKpis;

export const KPI_COLORS = DRAW_COLOR_KEYS;
