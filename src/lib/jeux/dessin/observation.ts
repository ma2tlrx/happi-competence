/**
 * Comportements que l'animateur peut relever pendant une partie de dessin (aide à l'observation, jamais un score).
 * Les codes sont stockés tels quels (game_draw_observations.behavior) : ne pas les renommer sans migration.
 * Les compétences visées : précision des consignes, structuration du discours, information pertinente, écoute,
 * reformulation, assertivité, gestion du temps, coopération.
 */
export type ObservedRole = 'communicant' | 'drawer';
export type Tone = 'strength' | 'watch';

export type BehaviorDef = { code: string; label: string };

export const BEHAVIORS: Record<ObservedRole, readonly BehaviorDef[]> = {
  communicant: [
    { code: 'consigne_precise', label: 'Consignes précises' },
    { code: 'discours_structure', label: 'Discours structuré' },
    { code: 'info_pertinente', label: 'Informations pertinentes' },
    { code: 'reformulation', label: 'Reformulation' },
    { code: 'assertivite', label: 'Assertivité' },
    { code: 'ecoute', label: 'Écoute des questions' },
    { code: 'gestion_temps', label: 'Gestion du temps' },
    { code: 'respect_regles', label: 'Respect des règles de parole' },
  ],
  drawer: [
    { code: 'ecoute', label: 'Écoute' },
    { code: 'question_pertinente', label: 'Question pertinente' },
    { code: 'demande_clarification', label: 'Demande de clarification' },
    { code: 'reformulation', label: 'Reformulation' },
    { code: 'cooperation', label: 'Coopération' },
    { code: 'initiative', label: 'Prise d’initiative' },
    { code: 'gestion_temps', label: 'Gestion du temps' },
    { code: 'respect_regles', label: 'Respect des règles de parole' },
  ],
};

export const TONES: Record<Tone, string> = { strength: 'Point fort', watch: 'À travailler' };

export function isBehaviorFor(role: ObservedRole, code: string): boolean {
  return BEHAVIORS[role].some((entry) => entry.code === code);
}

export function behaviorLabel(code: string): string {
  for (const role of ['communicant', 'drawer'] as const) {
    const found = BEHAVIORS[role].find((entry) => entry.code === code);
    if (found) return found.label;
  }
  return code;
}

export const NOTE_MAX = 1000;
