/**
 * Moteur des pistes métiers (module pur, sans IA, déterministe). Règles : docs/pistes-metiers.md.
 *
 * Depuis `pistes-2.0`, les pistes partent de ce que la personne veut faire, plus de ce que les savoir-être
 * « rapprochent » : ces derniers (« esprit d'équipe », « rigueur »…) sont communs à des centaines de fiches et
 * menaient à des métiers sans rapport avec le projet (« Guide de pêche » pour un futur animateur en école).
 *
 * 1. Projet écrit (« Ambitions » du questionnaire d'accueil) : les fiches dont une appellation reprend les mots
 *    du projet (« animateur », « vente », « accueil touristique »…) viennent d'abord ; jusqu'à deux pistes.
 * 2. Secteurs visés : métiers d'entrée de chaque secteur (liste choisie, `SECTOR_STARTER_FICHES`), un par
 *    secteur à tour de rôle, accessibles avec le parcours déclaré (access.ts).
 * 3. Sans projet ni secteur : métiers d'entrée de tous horizons (`GENERAL_STARTER_FICHES`), seulement si des
 *    points d'appui sont reliés aux savoir-être ROME (jamais de piste au hasard).
 * Les points d'appui observés (moteur d'évaluation existant) et les correspondances HAPPI ↔ savoir-être ROME
 * VALIDÉES servent à départager les métiers d'une même liste et à dire ce qui en rapproche la personne.
 * Trois pistes au plus, dans trois domaines professionnels différents ; aucun score n'est conservé ni affiché.
 */
import { CAREER_PATHS_COUNT, CAREER_PATHS_ENGINE_VERSION, type CareerPath, type CareerPathBasis, type CareerPaths, type CareerPathsUnavailable, type ChosenCareerPath } from './model';
import { accessRule, type AccessProfile } from './access';
import { GENERAL_STARTER_FICHES, isSectorCode, SECTOR_ROME_PREFIXES, SECTOR_STARTER_FICHES } from './sectors';

export type LinkType = 'equivalent' | 'close' | 'partial';

/** Poids d'une correspondance selon son type (réglage par défaut, documenté). */
export const LINK_WEIGHTS: Record<LinkType, number> = { equivalent: 1, close: 0.75, partial: 0.5 };

export const MAX_EXAMPLES = 3;

/** Parmi les métiers d'entrée d'un secteur, nombre de premiers que les points d'appui peuvent réordonner. */
export const STARTER_CHOICE = 3;

export type RomeReference = {
  /** Libellés officiels : grands domaines (« K ») et domaines professionnels (« K12 »). */
  domains: Record<string, string>;
  fiches: { code: string; appellations: string[]; savoirEtre: string[] }[];
};

export type CareerPathsInputs = {
  frameworks: {
    code: string;
    /** Le moteur d'évaluation juge les observations insuffisantes pour dégager des points d'appui. */
    insufficient: boolean;
    /** Codes des compétences « points d'appui » (moteur d'évaluation existant). */
    strengths: string[];
    skills: { code: string; name: string }[];
  }[];
  /** Correspondances VALIDÉES seulement. */
  mappings: { frameworkCode: string; skillCode: string; savoirEtreCode: string; savoirEtreLabel: string; linkType: LinkType }[];
  reference: RomeReference | null;
  /** Codes des secteurs déclarés au questionnaire d'accueil. */
  declaredSectors: string[];
  /** Projet écrit au questionnaire d'accueil (« Ambitions ») : les métiers qu'il nomme passent en premier. */
  ambitions?: string | null;
  /** Parcours déclaré (niveau d'études, expérience, projet) : écarte les métiers irréalistes. Absent : aucun filtre. */
  profile?: AccessProfile | null;
  source: string;
};

type Anchor = { code: string; label: string; weight: number; skills: string[] };

function unavailable(base: Omit<CareerPaths, 'status' | 'reason' | 'paths'>, reason: CareerPathsUnavailable): CareerPaths {
  return { ...base, status: 'unavailable', reason, paths: [] };
}

function examplesOf(appellations: string[], access: ReturnType<typeof accessRule>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  // Les appellations accessibles seulement, les plus accessibles d'abord (ordre du fichier à égalité).
  const ordered = appellations
    .map((label, index) => ({ label, index }))
    .filter((entry) => access.accessible(entry.label))
    .sort((a, b) => access.difficulty(a.label) - access.difficulty(b.label) || a.index - b.index)
    .map((entry) => entry.label);
  for (const raw of ordered) {
    const label = raw.trim();
    const key = label.toLocaleLowerCase('fr');
    if (!label || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length === MAX_EXAMPLES) break;
  }
  return out;
}

/** Points d'appui (1) et savoir-être ROME qui y sont reliés par une correspondance validée (2). */
function anchorsOf(inputs: Pick<CareerPathsInputs, 'frameworks' | 'mappings'>): { strengthNames: string[]; anchors: Map<string, Anchor> } {
  const strengthKeys: { framework: string; code: string; name: string }[] = [];
  for (const framework of inputs.frameworks) {
    if (framework.insufficient) continue;
    const names = new Map(framework.skills.map((skill) => [skill.code, skill.name]));
    for (const code of framework.strengths) strengthKeys.push({ framework: framework.code, code, name: names.get(code) ?? code });
  }
  const anchors = new Map<string, Anchor>();
  for (const key of strengthKeys) {
    for (const mapping of inputs.mappings) {
      if (mapping.frameworkCode !== key.framework || mapping.skillCode !== key.code) continue;
      const anchor = anchors.get(mapping.savoirEtreCode) ?? { code: mapping.savoirEtreCode, label: mapping.savoirEtreLabel, weight: 0, skills: [] };
      anchor.weight = Math.max(anchor.weight, LINK_WEIGHTS[mapping.linkType]);
      if (!anchor.skills.includes(key.name)) anchor.skills.push(key.name);
      anchors.set(anchor.code, anchor);
    }
  }
  return { strengthNames: strengthKeys.map((key) => key.name), anchors };
}

/**
 * Piste construite à partir d'une fiche choisie par le formateur : mêmes informations qu'une piste
 * recommandée (famille, exemples, savoir-être qui rejoignent les points d'appui). Aucun filtre
 * d'accessibilité : le choix du formateur prime ; l'intitulé principal de la fiche vient en premier.
 */
export function careerPathForFiche(inputs: Pick<CareerPathsInputs, 'frameworks' | 'mappings' | 'reference'>, ficheCode: string): ChosenCareerPath | null {
  const reference = inputs.reference;
  const fiche = reference?.fiches.find((entry) => entry.code === ficheCode);
  if (!reference || !fiche) return null;
  const subdomain = fiche.code.slice(0, 3);
  const domain = fiche.code[0]!;
  if (!reference.domains[subdomain] || !reference.domains[domain]) return null;
  const { anchors } = anchorsOf(inputs);
  const matched = [...new Set(fiche.savoirEtre)]
    .map((code) => anchors.get(code))
    .filter((anchor): anchor is Anchor => Boolean(anchor))
    .sort((a, b) => b.weight - a.weight || a.code.localeCompare(b.code));
  const access = accessRule(null);
  const [main, ...rest] = fiche.appellations;
  const others = [...rest].map((label, index) => ({ label, index })).sort((a, b) => access.difficulty(a.label) - access.difficulty(b.label) || a.index - b.index);
  const examples: string[] = [];
  for (const raw of [main ?? '', ...others.map((entry) => entry.label)]) {
    const label = raw.trim();
    if (label && !examples.some((example) => example.toLocaleLowerCase('fr') === label.toLocaleLowerCase('fr'))) examples.push(label);
    if (examples.length === MAX_EXAMPLES) break;
  }
  return {
    basis: 'chosen',
    domain: { code: domain, label: reference.domains[domain]! },
    subdomain: { code: subdomain, label: reference.domains[subdomain]! },
    ficheCode: fiche.code,
    examples,
    anchors: matched.map((anchor) => ({ code: anchor.code, label: anchor.label, happiSkills: [...anchor.skills] })),
  };
}

/** Mots du projet écrit qui ne désignent pas un métier (formules, études, généralités). Comparaison sans accents. */
const PROJECT_STOPWORDS = new Set(
  (
    'aimer aimerais aimerai aller alors annee annees apprentissage alternance aucun aucune aussi autre autres avant avec avenir avoir bien chez chose choses comme dans depuis devenir diplome diplomes donc encore encor ' +
    'emploi emplois entreprise envie etre etudes ecole ecoles faire formation formations futur gens idee idees jamais leur leurs mais metier metiers moins niveau nouveau objectif partir passer permis ' +
    'personne personnes peut peux plus plutot poste postes pour pouvoir projet quelque reprendre sais savoir secteur secteurs souhaite souhaiterais stage stages suis tard toujours tout toute tous tres ' +
    'travail travailler trouver vers veux voudrais vouloir domaine domaines aider aide autour quoi quand rien sait chose'
  ).split(' '),
);

/** Mots du projet dont le métier porte un autre mot (« vente » → « vendeur ») : chaque groupe compte une seule fois. */
const PROJECT_SYNONYMS: Record<string, string[]> = {
  vente: ['vente', 'vendeur'],
  vendre: ['vente', 'vendeur'],
  commerce: ['commerce', 'vendeur', 'commercial'],
  restauration: ['restauration', 'serveur', 'cuisinier'],
  cuisine: ['cuisine', 'cuisinier'],
  informatique: ['informatique', 'developpeur'],
  soin: ['soins', 'soignant'],
  soins: ['soins', 'soignant'],
  animation: ['animation', 'animateur'],
  sport: ['sport', 'sportif'],
  logistique: ['logistique', 'preparateur', 'cariste'],
  batiment: ['batiment', 'macon'],
  mecanique: ['mecanique', 'mecanicien'],
  coiffure: ['coiffure', 'coiffeur'],
  esthetique: ['esthetique', 'estheticien'],
  securite: ['securite', 'prevention'],
};

function fold(text: string): string {
  return text.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const stem = (word: string) => word.slice(0, 5);

/** Groupes de racines tirés du projet écrit (un groupe par mot utile). */
export function projectTerms(text: string | null | undefined): string[][] {
  if (!text) return [];
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const word of fold(text).split(/[^a-z]+/)) {
    if (word.length < 4 || PROJECT_STOPWORDS.has(word)) continue;
    const group = [...new Set((PROJECT_SYNONYMS[word] ?? [word]).map(stem))];
    const key = group.join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    groups.push(group);
  }
  return groups.slice(0, 8);
}

/** Nombre de groupes du projet retrouvés dans une appellation (un mot de l'appellation commence par la racine). */
function termsMatched(appellation: string, terms: string[][]): number {
  const words = fold(appellation).split(/[^a-z]+/).filter(Boolean);
  return terms.filter((group) => group.some((root) => words.some((word) => word.startsWith(root)))).length;
}

export function computeCareerPaths(inputs: CareerPathsInputs): CareerPaths {
  const declared = [...new Set(inputs.declaredSectors)].filter(isSectorCode);
  const access = accessRule(inputs.profile);
  const base = {
    engineVersion: CAREER_PATHS_ENGINE_VERSION,
    source: inputs.source,
    strengths: [] as string[],
    adapted: access.adapted,
  };

  const reference = inputs.reference;
  if (!reference || reference.fiches.length === 0) return unavailable(base, 'no_reference');

  const { strengthNames, anchors } = anchorsOf(inputs);
  base.strengths = strengthNames;

  const total = reference.fiches.length;
  const frequency = new Map<string, number>();
  for (const fiche of reference.fiches) for (const code of new Set(fiche.savoirEtre)) frequency.set(code, (frequency.get(code) ?? 0) + 1);
  const rarity = (code: string) => Math.log(1 + total / (frequency.get(code) ?? total));
  const byCode = new Map(reference.fiches.map((fiche) => [fiche.code, fiche]));

  /** Savoir-être de la fiche qui rejoignent les points d'appui, et leur poids (sert seulement à départager). */
  const matchOf = (fiche: RomeReference['fiches'][number]) => {
    const matched = [...new Set(fiche.savoirEtre)].map((code) => anchors.get(code)).filter((anchor): anchor is Anchor => Boolean(anchor));
    return { matched, rank: matched.reduce((sum, anchor) => sum + anchor.weight * rarity(anchor.code), 0) };
  };
  const known = (fiche: RomeReference['fiches'][number]) => Boolean(reference.domains[fiche.code.slice(0, 3)] && reference.domains[fiche.code[0]!]);

  type Pick = { fiche: RomeReference['fiches'][number]; basis: CareerPathBasis; lead: string[] };
  const chosen: Pick[] = [];
  const taken = (fiche: RomeReference['fiches'][number]) => chosen.some((entry) => entry.fiche.code.slice(0, 3) === fiche.code.slice(0, 3));
  const starters = new Set([...Object.values(SECTOR_STARTER_FICHES).flat(), ...GENERAL_STARTER_FICHES]);
  const sectorPrefixes = declared.flatMap((sector) => SECTOR_ROME_PREFIXES[sector]);

  // 1. Projet écrit : fiches dont une appellation reprend le plus de mots du projet. Le projet est celui de la
  //    personne : on admet les métiers accessibles avec une formation (comme si elle reprenait des études), mais
  //    pas ceux qui restent hors de portée (« Ingénieur d'études » pour un projet « climatisation » sans diplôme).
  const projectAccess = accessRule(inputs.profile ? { ...inputs.profile, twoYearPlan: 'etudes' } : null);
  const terms = projectTerms(inputs.ambitions);
  if (terms.length) {
    const scored = reference.fiches
      .filter(known)
      .map((fiche) => {
        const hits = fiche.appellations
          .map((label) => ({ label: label.trim(), score: termsMatched(label, terms) }))
          .filter((hit) => hit.label && hit.score > 0 && projectAccess.accessible(hit.label));
        const best = Math.max(0, ...hits.map((hit) => hit.score));
        return { fiche, best, lead: hits.filter((hit) => hit.score === best).map((hit) => hit.label), ...matchOf(fiche) };
      })
      .filter((entry) => entry.best > 0)
      .sort(
        (a, b) =>
          b.best - a.best ||
          Number(starters.has(b.fiche.code)) - Number(starters.has(a.fiche.code)) ||
          Number(sectorPrefixes.some((prefix) => b.fiche.code.startsWith(prefix))) - Number(sectorPrefixes.some((prefix) => a.fiche.code.startsWith(prefix))) ||
          b.lead.length - a.lead.length ||
          b.rank - a.rank ||
          a.fiche.code.localeCompare(b.fiche.code),
      );
    const top = scored[0]?.best ?? 0;
    // Deux pistes au plus. La seconde doit reprendre autant de mots du projet que la première, et être un métier
    // d'entrée ou reprendre au moins deux mots (« mécanique auto » ne donne pas « Agent d'équipement automatisé »).
    for (const entry of scored) {
      if (chosen.length >= CAREER_PATHS_COUNT - 1 || entry.best < top) break;
      if (chosen.length > 0 && !starters.has(entry.fiche.code) && entry.best < 2) continue;
      if (!taken(entry.fiche)) chosen.push({ fiche: entry.fiche, basis: 'declared_project', lead: entry.lead });
    }
  }

  // 2 et 3. Métiers d'entrée accessibles, dans l'ordre de la liste (le plus courant d'abord). Les points d'appui
  //    départagent seulement les trois premiers : ils ne font jamais passer un métier rare devant un métier courant.
  const startersOf = (codes: readonly string[]) => {
    const usable = codes
      .map((code, index) => ({ fiche: byCode.get(code), index }))
      .filter((entry): entry is { fiche: RomeReference['fiches'][number]; index: number } => Boolean(entry.fiche && known(entry.fiche)))
      .filter((entry) => access.accessible(entry.fiche.appellations[0] ?? '') && examplesOf(entry.fiche.appellations, access).length > 0)
      .map((entry) => ({ ...entry, ...matchOf(entry.fiche) }));
    const head = usable.slice(0, STARTER_CHOICE).sort((a, b) => b.rank - a.rank || a.index - b.index);
    return [...head, ...usable.slice(STARTER_CHOICE)].map((entry) => entry.fiche);
  };

  const sectorLists = declared.map((sector) => startersOf(SECTOR_STARTER_FICHES[sector])).filter((list) => list.length > 0);
  // Un métier par secteur, à tour de rôle, dans l'ordre où la personne les a déclarés.
  for (let round = 0; chosen.length < CAREER_PATHS_COUNT && sectorLists.some((list) => list.length > round); round += 1) {
    for (const list of sectorLists) {
      if (chosen.length >= CAREER_PATHS_COUNT) break;
      const next = list.find((fiche) => !taken(fiche));
      if (next) chosen.push({ fiche: next, basis: 'declared_sector', lead: [] });
    }
  }

  if (chosen.length === 0) {
    // Ni projet reconnu, ni secteur : métiers d'entrée de tous horizons, seulement si des points d'appui y mènent.
    if (inputs.mappings.length === 0) return unavailable(base, 'no_validated_mappings');
    if (strengthNames.length === 0) return unavailable(base, 'no_strengths');
    if (anchors.size === 0) return unavailable(base, 'no_anchors');
    for (const fiche of startersOf(GENERAL_STARTER_FICHES)) {
      if (chosen.length >= CAREER_PATHS_COUNT) break;
      if (!taken(fiche) && matchOf(fiche).matched.length > 0) chosen.push({ fiche, basis: 'strengths', lead: [] });
    }
    if (chosen.length === 0) return unavailable(base, 'no_anchors');
  }

  const paths: CareerPath[] = chosen.map(({ fiche, basis, lead }) => {
    const { matched } = matchOf(fiche);
    const examples: string[] = [];
    for (const raw of [...lead, ...examplesOf(fiche.appellations, basis === 'declared_project' ? projectAccess : access)]) {
      const label = raw.trim();
      if (label && !examples.some((example) => fold(example) === fold(label))) examples.push(label);
      if (examples.length === MAX_EXAMPLES) break;
    }
    return {
      basis,
      domain: { code: fiche.code[0]!, label: reference.domains[fiche.code[0]!]! },
      subdomain: { code: fiche.code.slice(0, 3), label: reference.domains[fiche.code.slice(0, 3)]! },
      ficheCode: fiche.code,
      examples,
      anchors: [...matched]
        .sort((a, b) => b.weight * rarity(b.code) - a.weight * rarity(a.code) || a.code.localeCompare(b.code))
        .map((anchor) => ({ code: anchor.code, label: anchor.label, happiSkills: [...anchor.skills] })),
    };
  });

  return { ...base, status: 'ok', reason: null, paths };
}
