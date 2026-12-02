/**
 * Accessibilité d'un métier selon le parcours déclaré (questionnaire d'accueil) : niveau d'études,
 * expérience professionnelle, projet à deux ans. Module pur.
 *
 * Le référentiel ROME stocké ne dit pas quel diplôme chaque métier demande. On en tire une
 * estimation prudente à partir du libellé de l'appellation (« Ingénieur », « Médecin »,
 * « Responsable de… », « Directeur… ») : c'est un garde-fou contre les pistes irréalistes
 * (proposer « Chef de laboratoire » à une personne sans diplôme), pas une règle d'admission.
 * Règles documentées dans docs/pistes-metiers.md.
 */

/** Rang des niveaux d'études du questionnaire (null : inconnu ou « Autre » : aucun filtre d'études). */
const STUDY_RANK: Record<string, number> = {
  sans_diplome: 0,
  cap: 1,
  bep: 1,
  bac_general: 2,
  bac_techno: 2,
  bac_pro: 2,
  daeu: 2,
  bac_2: 3,
  licence: 4,
  maitrise: 5,
  master: 6,
  doctorat: 7,
};

export type AccessProfile = {
  studyLevel: string | null;
  experience: string | null;
  twoYearPlan: string | null;
};

/** Études longues (Bac+5 et plus le plus souvent) : professions réglementées, ingénierie, recherche, direction. */
const LONG_STUDIES =
  /\b(ingenieur|medecin|pharmacien|chirurgien|veterinaire|chercheur|charge de recherche|chargee de recherche|enseignant-chercheur|professeur|avocat|notaire|magistrat|juge|architecte|psychanalyste|dentiste|sage-femme|maieuticien|osteopathe|kinesitherapeute|orthophoniste|docteur|biologiste|actuaire|urbaniste|conservateur|commissaire|directeur|directrice|data|economiste|expert-comptable|geometre-expert|pilote de ligne|pilote de chasse|controleur aerien|controleuse aerienne|prefet|prefete|ambassadeur|ambassadrice|cabinet ministeriel|secretaire general|historien|historienne|mathematicien|mathematicienne|physicien|physicienne|astrophysicien|chimiste|linguiste|oceanographe|statisticien|statisticienne|fiscaliste|trader|fusion et acquisition|risques financiers|genetique|protection des donnees|ia|orthodontiste|audioprothesiste|orthoptiste|physiotherapeute|chiropracteur|chiropractrice|demographe|astronome|paleographe|botaniste|lecteur de langues|lectrice de langues|anesthesiste|principal|principale|ministre du culte|surintendant|surintendante)\b|\b\w*(chirurgien|statisticien|logue|logiste|iatre)/;

/** Études supérieures courtes (Bac+2/3) ou poste d'encadrement qualifié. */
const HIGHER_STUDIES =
  /\b(responsable|cadre|manager|consultant|auditeur|analyste|expert|juriste|infirmier|infirmiere|educateur specialise|educatrice specialisee|technicien superieur|charge d'etudes|chargee d'etudes|charge de mission|chargee de mission|controleur de gestion|controleuse de gestion|inspecteur|inspectrice|officier|attache|administrateur|administratrice|chef de projet|cheffe de projet|chef de service|cheffe de service|chef de laboratoire|cheffe de laboratoire|ergotherapeute|psychomotricien|dieteticien|opticien|opticienne|manipulateur|manipulatrice|podologue|orthoprothesiste|assistant social|assistante sociale|conseiller principal|conseillere principale|enseignant|enseignante|product owner|developpeur|developpeuse|specialiste|geometre|journaliste|interprete|documentaliste|logisticien|logisticienne|capitaine|controleur des impots|controleuse des impots|charge de projet|chargee de projet|charge de developpement|chargee de developpement|charge de partenariat|chargee de partenariat|charge de plaidoyer|chargee de plaidoyer|charge de formation|chargee de formation|charge de validation|chargee de validation|redacteur medical|redactrice medicale|conseiller d'orientation|conseillere d'orientation|bilan professionnel|geomaticien|geomaticienne|ergonome|prothesiste dentaire|puericulteur|puericultrice|delegue de l'assurance maladie|deleguee de l'assurance maladie)/;

/** Métiers techniques : un premier diplôme professionnel (CAP, Bac pro) est en général demandé. */
const TECHNICAL = /\b(technicien|technicienne|electronicien|electronicienne|mecatronicien|mecatronicienne|instrumentiste|programmeur|programmeuse)\b/;

/** Postes d'encadrement : une expérience professionnelle est attendue. */
const MANAGEMENT = /\b(responsable|directeur|directrice|chef|cheffe|cadre|manager|superviseur|superviseuse|gerant|gerante|coordinateur|coordinatrice|coordonnateur|coordonnatrice)\b/;

/** Encadrement de proximité qui ne demande pas de diplôme particulier. */
const FRONTLINE_LEAD = /\b(chef|cheffe)s? (d'equipe|de rang|de partie|de rayon|de caisse|de quai|cuisinier|cuisiniere)/;

function normalize(label: string): string {
  return label.toLocaleLowerCase('fr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'");
}

/** Rang d'études estimé pour exercer ce métier (0 : sans exigence particulière, 2 : premier diplôme professionnel, 3 : Bac+2/3, 5 : études longues). */
export function requiredRank(label: string): number {
  const text = normalize(label);
  if (LONG_STUDIES.test(text)) return 5;
  if (HIGHER_STUDIES.test(text) && !FRONTLINE_LEAD.test(text)) return 3;
  if (TECHNICAL.test(text)) return 2;
  return 0;
}

export function isManagement(label: string): boolean {
  return MANAGEMENT.test(normalize(label));
}

/** Plafond appliqué quand le niveau d'études n'est pas connu : jusqu'aux études supérieures courtes. */
const UNKNOWN_CEILING = 3;

export type AccessRule = {
  /** Le parcours déclaré permet un filtrage (sinon les pistes ne sont qu'ordonnées par accessibilité). */
  adapted: boolean;
  accessible: (label: string) => boolean;
  /** Pour ordonner les exemples : les métiers les plus accessibles d'abord. */
  difficulty: (label: string) => number;
};

/**
 * Règle d'accès d'une personne. Un métier est retenu s'il demande au plus un niveau d'études
 * au-dessus du sien (formation courte, alternance), deux si elle prévoit de reprendre des études ;
 * les postes d'encadrement sont écartés quand elle déclare n'avoir aucune expérience.
 */
export function accessRule(profile: AccessProfile | null | undefined): AccessRule {
  const rank = profile?.studyLevel != null ? STUDY_RANK[profile.studyLevel] : undefined;
  const noExperience = profile?.experience === 'aucune';
  const studying = profile?.twoYearPlan === 'etudes' || profile?.twoYearPlan === 'alternance';
  // Niveau inconnu : le public HAPPI vise l'emploi à court terme, les métiers à études longues sont écartés par prudence.
  const ceiling = rank === undefined ? UNKNOWN_CEILING : rank + (studying ? 2 : 1);
  const difficulty = (label: string) => requiredRank(label) + (isManagement(label) ? 1 : 0);
  return {
    adapted: rank !== undefined || noExperience,
    accessible: (label) => requiredRank(label) <= ceiling && !(noExperience && isManagement(label) && !FRONTLINE_LEAD.test(normalize(label))),
    difficulty,
  };
}
