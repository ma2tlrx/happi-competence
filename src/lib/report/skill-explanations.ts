/**
 * Explication en mots simples de chaque compétence des référentiels HAPPI, pour la synthèse
 * du bilan (une ligne par compétence). Textes fixes, relus par l'équipe : l'IA n'en produit pas.
 * Une compétence absente d'ici est expliquée par la définition du référentiel.
 */
export const SKILL_EXPLANATIONS: Record<string, string> = {
  // Compétences transversales
  relationnel: 'Créer et entretenir de bons échanges avec les autres.',
  esprit_d_equipe: 'Travailler avec les autres vers un objectif commun, partager et s’entraider.',
  comprehension: 'Comprendre une consigne, une situation ou un problème avant d’agir.',
  adaptabilite: 'S’ajuster quand la situation, les règles ou les personnes changent.',
  gestion_des_priorites: 'Repérer ce qui est le plus important ou le plus urgent et commencer par là.',
  gestion_du_stress: 'Garder son calme et rester efficace sous la pression ou face à l’imprévu.',
  leadership: 'Entraîner le groupe, donner une direction et aider chacun à trouver sa place.',
  force_de_proposition: 'Proposer des idées et des solutions plutôt qu’attendre.',
  organisation: 'Préparer, ordonner et répartir son travail pour avancer sans se disperser.',
  implication: 'S’engager dans l’activité et y mettre de l’énergie jusqu’au bout.',
  analyse_des_problemes: 'Décomposer une difficulté pour en trouver les causes et des pistes de solution.',
  curiosite: 'Avoir envie de découvrir, de poser des questions et d’apprendre.',
  autonomie: 'Avancer seul quand il le faut, sans attendre qu’on dise quoi faire.',
  respect_des_delais: 'Tenir le temps donné et finir ce qui est demandé à l’heure.',
  polyvalence: 'Passer d’une tâche ou d’un rôle à un autre sans perdre en qualité.',
  respect_des_consignes: 'Suivre les règles et les instructions données.',
  professionnalisme: 'Adopter une attitude fiable et sérieuse : ponctualité, tenue, respect des autres.',
  rigueur: 'Travailler avec soin et précision, vérifier ce que l’on fait.',
  // Habiletés socio-cognitives
  auto_evaluation: 'Prendre du recul sur ce que l’on a fait pour savoir ce qui a marché ou non.',
  auto_regulation: 'Maîtriser ses émotions et ses réactions pour rester dans l’action.',
  auto_organisation: 'Trouver par soi-même les ressources et la méthode pour réussir une tâche.',
  auto_mobilisation: 'Se mettre en mouvement et garder sa motivation face à un défi.',
  sensibilite_sociale: 'Percevoir ce que ressentent et attendent les autres.',
  adaptation_relationnelle: 'Ajuster sa façon de parler et d’agir selon la personne en face.',
  cooperation: 'Contribuer à une action collective et faire sa part.',
  raisonnement_logique: 'Tirer des conclusions justes à partir des informations disponibles.',
  planification: 'Organiser les étapes d’une action dans le temps.',
  arbitrage: 'Choisir entre plusieurs options et pouvoir expliquer son choix.',
  traitement_de_l_information: 'Rechercher, trier et comprendre les informations utiles.',
  synthese: 'Résumer l’essentiel d’une situation ou d’un échange.',
  conceptualisation: 'Passer d’exemples concrets à une idée générale.',
  flexibilite_mentale: 'Imaginer d’autres façons de faire ou d’autres usages.',
  projection: 'Anticiper ce qui peut se passer à partir de plusieurs éléments.',
  approche_globale: 'Voir comment les éléments d’une situation s’influencent entre eux.',
};

export function explainSkill(skill: { code: string; description: string | null }): string {
  return SKILL_EXPLANATIONS[skill.code] ?? skill.description?.trim() ?? '';
}

/** Lecture de l'écart entre l'auto-évaluation et le niveau observé (même échelle seulement). */
export type SelfGap = 'above' | 'close' | 'below' | 'not_observed' | 'no_self';

export function selfGap(skill: { levelValue: number | null; self: { value: number } | null }): SelfGap {
  if (skill.levelValue === null) return 'not_observed';
  if (!skill.self) return 'no_self';
  const diff = skill.levelValue - skill.self.value;
  if (diff >= 1) return 'above';
  if (diff <= -1) return 'below';
  return 'close';
}

export const SELF_GAP_LABELS: Record<SelfGap, string> = {
  above: 'Au-dessus de votre ressenti',
  close: 'Proche de votre ressenti',
  below: 'En dessous de votre ressenti',
  not_observed: 'Pas encore observée',
  no_self: 'Sans auto-évaluation',
};

/** Libellés courts, pour la colonne du tableau. */
export const SELF_GAP_SHORT: Record<SelfGap, string> = {
  above: 'Au-dessus',
  close: 'Proche',
  below: 'En dessous',
  not_observed: '—',
  no_self: '—',
};

/**
 * Raccourcit un texte à `max` caractères au plus : à la fin d'une phrase si possible,
 * sinon à la fin d'un mot, avec des points de suspension. Garantit que la synthèse tient en 5 pages.
 */
export function clip(text: string | null | undefined, max: number): string {
  const value = (text ?? '').replace(/\s+/g, ' ').trim();
  if (value.length <= max) return value;
  const head = value.slice(0, max);
  const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (sentence >= max * 0.6) return head.slice(0, sentence + 1);
  const word = head.slice(0, max - 1).lastIndexOf(' ');
  return `${head.slice(0, word > 0 ? word : max - 1).replace(/[,;:\s]+$/, '')}…`;
}
