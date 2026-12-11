/** Libellés de la grille de l'animateur (identiques à ObservationCriteria du jeu). */
export const CRITERIA: Record<string, string> = {
  initiatives: 'Prend des initiatives',
  clear_instructions: 'Donne des consignes compréhensibles',
  listens_proposals: 'Écoute les propositions',
  handles_disagreement: 'Gère un désaccord',
  fair_distribution: 'Répartit équitablement',
  stays_calm: 'Reste calme face aux difficultés',
  adapts_organisation: 'Modifie son organisation',
  fosters_autonomy: 'Favorise l’autonomie',
};

export const LEVELS: Record<string, string> = {
  not_observable: 'Non observable',
  not_observed: 'Pas observé',
  rarely: 'Rarement',
  often: 'Souvent',
  very_often: 'Très souvent',
};

const CONFIDENCE: Record<string, string> = { low: 'faible', medium: 'moyenne', high: 'élevée' };
const STATUS: Record<string, string> = {
  not_observable: 'non observable',
  not_measured: 'non mesuré',
  insufficient: 'données insuffisantes',
};

/** Valeur lisible d'un indicateur : jamais de note, seulement la mesure, son unité et sa confiance. */
export function formatKpi(k: { has_value: boolean; value: number; unit: string; confidence: string; status: string }): string {
  if (!k.has_value) return STATUS[k.status] ?? 'sans valeur';
  const value = Number.isInteger(k.value) ? String(k.value) : k.value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  const unit = k.unit === '%' ? ' %' : k.unit === 's' ? ' s' : k.unit && k.unit !== 'ratio' ? ` ${k.unit}` : '';
  const confidence = CONFIDENCE[k.confidence];
  return confidence ? `${value}${unit} (confiance ${confidence})` : `${value}${unit}`;
}
