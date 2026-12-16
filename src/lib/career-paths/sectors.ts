import { SECTORS } from '@/lib/intake/codes';

/**
 * Secteurs visés (questionnaire d'accueil, étape 4) → grands domaines (« K ») ou domaines
 * professionnels (« K12 ») du ROME. Alignement de nomenclatures, documenté dans
 * docs/pistes-metiers.md et modifiable ici : il ne touche ni aux niveaux ni aux barèmes.
 */
export const SECTOR_ROME_PREFIXES: Record<keyof typeof SECTORS, readonly string[]> = {
  commerce_vente: ['D', 'M17'],
  informatique_numerique: ['M18', 'I14'],
  sante_social: ['J', 'K11', 'K12', 'K13'],
  securite_defense: ['K17', 'K25'],
  art_design: ['B', 'E', 'L11', 'L12', 'L13', 'L15'],
  hotellerie_restauration: ['G11', 'G13', 'G14', 'G15', 'G16', 'G17', 'G18'],
  btp_artisanat: ['F', 'B', 'D11'],
  sport_animation: ['G12', 'L14', 'K12'],
  finance_gestion: ['C', 'M12', 'M13', 'M14'],
  education_formation: ['K21'],
  transport_logistique: ['N'],
  industrie_production: ['H', 'I'],
  autre: [],
};

export const isSectorCode = (code: string): code is keyof typeof SECTORS => Object.prototype.hasOwnProperty.call(SECTORS, code);

export function sectorLabel(code: keyof typeof SECTORS): string {
  return SECTORS[code];
}

/**
 * Familles de métiers « grand public » (domaines professionnels ROME) : celles qui recrutent largement des
 * personnes en insertion, sans long cursus ni réseau particulier. Hors des secteurs que la personne a
 * déclarés, les pistes ne sont choisies QUE parmi elles : plus de « Instruments de musique », de
 * « Services funéraires » ou de « Recherche » proposés à partir des seuls savoir-être, qui sont trop
 * généraux pour justifier un métier de niche. Dans un secteur déclaré, toutes les familles restent possibles.
 * Liste éditable ici (choix pédagogique, documenté dans docs/pistes-metiers.md).
 */
export const MAINSTREAM_SUBDOMAINS: ReadonlySet<string> = new Set([
  // Agriculture, espaces verts, animaux
  'A12', 'A14', 'A15',
  // Assurance, banque, immobilier (accueil et conseil clientèle)
  'C11', 'C12', 'C15',
  // Commerce, vente, grande distribution
  'D11', 'D12', 'D14', 'D15',
  // Communication, industries graphiques
  'E11', 'E13',
  // BTP
  'F13', 'F15', 'F16', 'F17',
  // Hôtellerie, restauration, tourisme, animation
  'G11', 'G12', 'G15', 'G16', 'G17', 'G18',
  // Industrie et production
  'H13', 'H15', 'H21', 'H22', 'H26', 'H28', 'H29', 'H32', 'H33', 'H34',
  // Installation et maintenance
  'I12', 'I13', 'I14', 'I16',
  // Santé (soins et assistance, sans études longues)
  'J13', 'J15',
  // Services à la personne, social, sécurité, propreté, formation, insertion
  'K11', 'K12', 'K13', 'K17', 'K18', 'K21', 'K22', 'K23', 'K25',
  // Spectacle (techniciens)
  'L15',
  // Gestion, administration, ressources humaines, numérique
  'M12', 'M14', 'M15', 'M16', 'M18',
  // Transport et logistique
  'N11', 'N12', 'N13', 'N22', 'N41', 'N43', 'N44',
]);

/**
 * Métiers d'entrée par secteur visé (depuis `pistes-2.0`) : fiches ROME qui recrutent largement des jeunes en insertion,
 * sans long cursus, dans l'ordre où on les présente (le plus courant d'abord). C'est dans cette liste, et non dans les
 * 1 900 fiches du ROME, que le moteur choisit les pistes d'un secteur : les savoir-être, communs à des centaines de
 * métiers, ne servent plus qu'à départager ces métiers. Choix pédagogique, éditable ici (docs/pistes-metiers.md).
 */
export const SECTOR_STARTER_FICHES: Record<keyof typeof SECTORS, readonly string[]> = {
  commerce_vente: ['D1214', 'D1507', 'D1505', 'D1106', 'D1212'],
  informatique_numerique: ['I1401', 'M1810', 'M1805', 'M1801'],
  sante_social: ['J1501', 'K1302', 'J1301', 'K1304', 'K1303'],
  securite_defense: ['K2503', 'K1707'],
  art_design: ['E1205', 'B1301', 'E1104'],
  hotellerie_restauration: ['G1603', 'G1803', 'G1602', 'G1703', 'G1501', 'G1801'],
  btp_artisanat: ['F1704', 'F1606', 'F1703', 'F1602', 'F1603'],
  sport_animation: ['G1203', 'G1204', 'G1202', 'K1206'],
  finance_gestion: ['M1602', 'M1606', 'C1401', 'M1203'],
  education_formation: ['G1203', 'K2104', 'K1303', 'K2111'],
  transport_logistique: ['N1103', 'N1105', 'N1101', 'N4105', 'N4101'],
  industrie_production: ['H3302', 'H2102', 'H2909', 'I1304'],
  autre: [],
};

/** Sans projet ni secteur déclaré : métiers d'entrée de tous horizons, départagés par les points d'appui. */
export const GENERAL_STARTER_FICHES: readonly string[] = ['D1507', 'G1603', 'M1601', 'N1103', 'K1304', 'D1505', 'K2503', 'A1203', 'H3302', 'G1803'];
