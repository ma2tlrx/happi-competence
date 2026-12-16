import { describe, expect, it } from 'vitest';

import { careerPathForFiche, computeCareerPaths, projectTerms, type CareerPathsInputs, type RomeReference } from './engine';
import { effectiveCareerPaths } from './model';
import { GENERAL_STARTER_FICHES, SECTOR_ROME_PREFIXES, SECTOR_STARTER_FICHES } from './sectors';

/**
 * Référentiel miniature. Savoir-être : 6D102 (esprit d'équipe, très répandu), 6D108 (autonomie), 6D105 (inspirer, rare).
 * H2501 et G1201 sont des métiers « de niche » très proches des points d'appui : ils ne doivent jamais sortir seuls.
 */
function reference(): RomeReference {
  const fiche = (code: string, appellations: string[], savoirEtre: string[]) => ({ code, appellations, savoirEtre });
  return {
    domains: {
      D: 'Commerce, Vente et Grande distribution',
      F: 'Construction, Bâtiment et Travaux publics',
      G: 'Hôtellerie-Restauration, Tourisme, Loisirs et Animation',
      H: 'Industrie',
      I: 'Installation et Maintenance',
      J: 'Santé',
      K: 'Services à la personne et à la collectivité',
      M: 'Support à l’entreprise',
      N: 'Transport et Logistique',
      D11: 'Commerce alimentaire',
      D12: 'Commerce non alimentaire',
      D15: 'Grande distribution',
      F11: 'Conception et études',
      F16: 'Second œuvre',
      G12: "Animation d'activités de loisirs",
      G16: 'Production culinaire',
      H25: 'Traitements thermiques',
      H29: 'Mécanique, travail des métaux',
      I16: 'Maintenance de véhicules',
      J15: 'Soins paramédicaux',
      K12: 'Action sociale, socio-éducative et socio-culturelle',
      K13: 'Aide à la vie quotidienne',
      M16: 'Secrétariat et assistance',
      N11: 'Magasinage, manutention',
      N13: "Personnel d'encadrement de la logistique",
    },
    fiches: [
      fiche('D1106', ['Vendeur / Vendeuse en épicerie'], ['6D102']),
      fiche('D1214', ['Vendeur / Vendeuse en prêt-à-porter', 'Vendeur / Vendeuse en lingerie'], ['6D102']),
      fiche('D1505', ['Hôte / Hôtesse de caisse', 'Caissier / Caissière'], ['6D102']),
      fiche('D1507', ['Employé / Employée de rayon libre-service'], ['6D102']),
      fiche('F1106', ["Ingénieur / Ingénieure d'études en génie climatique"], ['6D108']),
      fiche('F1603', ['Plombier / Plombière sanitaire', 'Installateur / Installatrice chauffage et climatisation'], ['6D108']),
      fiche('G1201', ['Guide-accompagnateur / Guide-accompagnatrice de pêche'], ['6D105', '6D108', '6D102']),
      fiche('G1203', ['Animateur / Animatrice jeunesse', "Animateur / Animatrice d'accueil périscolaire"], ['6D102']),
      fiche('G1603', ['Equipier polyvalent / Equipière polyvalente de restauration rapide'], ['6D102', '6D108']),
      fiche('H2501', ['Opérateur / Opératrice de traitement thermique'], ['6D105', '6D108', '6D102']),
      fiche('H2909', ["Agent / Agente d'équipement automatisé de fabrication"], ['6D108']),
      fiche('I1604', ['Mécanicien / Mécanicienne automobile'], ['6D108']),
      fiche('J1501', ['Aide-soignant / Aide-soignante'], ['6D102']),
      fiche('K1206', ['Animateur coordinateur socioculturel / Animatrice coordinatrice socioculturelle'], ['6D102', '6D105']),
      fiche('K1303', ["Garde d'enfant"], ['6D102']),
      fiche('M1601', ["Chargé / Chargée d'accueil"], ['6D102', '6D108']),
      fiche('N1103', ['Préparateur / Préparatrice de commandes'], ['6D108']),
      fiche('N1301', ['Chef / Cheffe d’équipe logistique'], ['6D108', '6D102']),
    ],
  };
}

const SE_LABELS = { '6D102': "Avoir l'esprit d'équipe", '6D105': 'Inspirer, donner du sens', '6D108': "Faire preuve d'autonomie" } as const;

function inputs(overrides: Partial<CareerPathsInputs> = {}): CareerPathsInputs {
  return {
    frameworks: [
      {
        code: 'transversal',
        insufficient: false,
        strengths: ['esprit_d_equipe', 'autonomie', 'leadership'],
        skills: [
          { code: 'esprit_d_equipe', name: "Esprit d'équipe" },
          { code: 'autonomie', name: 'Autonomie' },
          { code: 'leadership', name: 'Leadership' },
        ],
      },
      { code: 'sociocognitive', insufficient: true, strengths: [], skills: [{ code: 'cooperation', name: 'Coopération' }] },
    ],
    mappings: [
      { frameworkCode: 'transversal', skillCode: 'esprit_d_equipe', savoirEtreCode: '6D102', savoirEtreLabel: SE_LABELS['6D102'], linkType: 'equivalent' },
      { frameworkCode: 'transversal', skillCode: 'autonomie', savoirEtreCode: '6D108', savoirEtreLabel: SE_LABELS['6D108'], linkType: 'equivalent' },
      { frameworkCode: 'transversal', skillCode: 'leadership', savoirEtreCode: '6D105', savoirEtreLabel: SE_LABELS['6D105'], linkType: 'partial' },
      { frameworkCode: 'sociocognitive', skillCode: 'cooperation', savoirEtreCode: '6D102', savoirEtreLabel: SE_LABELS['6D102'], linkType: 'close' },
    ],
    reference: reference(),
    declaredSectors: [],
    ambitions: null,
    source: 'ROME 4.0 (France Travail), version 26M10',
    ...overrides,
  };
}

const codes = (result: ReturnType<typeof computeCareerPaths>) => result.paths.map((path) => path.ficheCode);
const NICHE = ['G1201', 'H2501'];

describe('pistes métiers : cas où rien n’est proposé (jamais de piste au hasard)', () => {
  it('sans référentiel ROME', () => {
    expect(computeCareerPaths(inputs({ reference: null }))).toMatchObject({ status: 'unavailable', reason: 'no_reference', paths: [] });
    expect(computeCareerPaths(inputs({ reference: { domains: {}, fiches: [] } }))).toMatchObject({ reason: 'no_reference' });
  });

  it('ni projet ni secteur : il faut des correspondances validées et des points d’appui', () => {
    expect(computeCareerPaths(inputs({ mappings: [] }))).toMatchObject({ status: 'unavailable', reason: 'no_validated_mappings' });
    const insufficient = inputs().frameworks.map((framework) => ({ ...framework, insufficient: true, strengths: [] }));
    expect(computeCareerPaths(inputs({ frameworks: insufficient }))).toMatchObject({ status: 'unavailable', reason: 'no_strengths' });
    const unlinked = [{ code: 'transversal', insufficient: false, strengths: ['autre'], skills: [{ code: 'autre', name: 'Autre' }] }];
    expect(computeCareerPaths(inputs({ frameworks: unlinked }))).toMatchObject({ status: 'unavailable', reason: 'no_anchors', strengths: ['Autre'] });
  });

  it('un projet sans mot de métier (« Je ne sais pas du tout ») ne donne aucun mot à chercher', () => {
    expect(projectTerms('Je ne sais pas du tout')).toEqual([]);
    expect(projectTerms('je ne sais pas encor')).toEqual([]);
    expect(projectTerms(null)).toEqual([]);
  });
});

describe('pistes métiers : le projet écrit d’abord', () => {
  it('« animateur dans les écoles » donne des métiers d’animateur, jamais un métier de niche', () => {
    const result = computeCareerPaths(inputs({ ambitions: 'animateur dans les écoles', declaredSectors: ['sante_social', 'sport_animation'] }));
    expect(result.status).toBe('ok');
    expect(result.paths[0]).toMatchObject({ basis: 'declared_project', ficheCode: 'G1203' });
    expect(result.paths[0]!.examples[0]).toMatch(/^Animateur/);
    expect(result.paths.filter((path) => path.basis === 'declared_project').length).toBeLessThanOrEqual(2);
    for (const code of NICHE) expect(codes(result)).not.toContain(code);
  });

  it('le projet suffit, même sans correspondance validée ni point d’appui (la piste n’affiche alors aucun savoir-être)', () => {
    const result = computeCareerPaths(inputs({ ambitions: 'Vente', mappings: [] }));
    expect(result.status).toBe('ok');
    expect(result.paths.every((path) => path.basis === 'declared_project' && path.anchors.length === 0)).toBe(true);
    expect(result.paths[0]!.examples[0]).toMatch(/^Vendeur/);
  });

  it('un métier hors de portée, même avec une formation, n’est pas proposé (« climatisation » sans diplôme)', () => {
    const result = computeCareerPaths(inputs({ ambitions: 'Climatisation', profile: { studyLevel: 'sans_diplome', experience: 'aucune', twoYearPlan: 'emploi' } }));
    expect(codes(result)).toContain('F1603');
    expect(codes(result)).not.toContain('F1106');
    expect(result.paths[0]!.examples[0]).toBe('Installateur / Installatrice chauffage et climatisation');
  });

  it('la seconde piste du projet doit être un métier courant ou reprendre deux mots du projet', () => {
    const result = computeCareerPaths(inputs({ ambitions: 'travailler dans la mécanique auto' }));
    expect(codes(result)).toEqual(['I1604']);
  });

  it('le texte du projet n’est jamais conservé dans le bilan', () => {
    const result = computeCareerPaths(inputs({ ambitions: 'animateur dans les écoles de Nîmes', declaredSectors: ['commerce_vente'] }));
    const stored = JSON.stringify(result);
    expect(stored).not.toMatch(/Nîmes|écoles/);
    expect(stored).not.toMatch(/commerce_vente|Commerce & vente/);
  });
});

describe('pistes métiers : métiers d’entrée des secteurs visés', () => {
  it('un secteur : ses métiers d’entrée, dans des domaines professionnels différents, jamais un métier de niche', () => {
    const result = computeCareerPaths(inputs({ declaredSectors: ['commerce_vente'] }));
    expect(result.paths.every((path) => path.basis === 'declared_sector')).toBe(true);
    expect(codes(result)).toEqual(['D1214', 'D1507', 'D1106']);
    for (const code of NICHE) expect(codes(result)).not.toContain(code);
  });

  it('plusieurs secteurs : un métier par secteur, à tour de rôle', () => {
    const result = computeCareerPaths(inputs({ declaredSectors: ['hotellerie_restauration', 'commerce_vente'] }));
    expect(codes(result)).toEqual(['G1603', 'D1214', 'D1507']);
  });

  it('les points d’appui réordonnent seulement les trois premiers métiers d’un secteur', () => {
    const ref = reference();
    ref.fiches.find((fiche) => fiche.code === 'D1505')!.savoirEtre = ['6D105', '6D108', '6D102'];
    ref.fiches.find((fiche) => fiche.code === 'D1106')!.savoirEtre = ['6D105', '6D108', '6D102'];
    const result = computeCareerPaths(inputs({ reference: ref, declaredSectors: ['commerce_vente'] }));
    // D1505 (3e de la liste) passe devant ; D1106 (4e) ne double pas les métiers plus courants.
    expect(codes(result)).toEqual(['D1505', 'D1214', 'D1106']);
  });

  it('un métier d’entrée hors de portée du parcours est écarté', () => {
    const ref = reference();
    ref.fiches.find((fiche) => fiche.code === 'D1214')!.appellations = ['Responsable de rayon prêt-à-porter'];
    const result = computeCareerPaths(inputs({ reference: ref, declaredSectors: ['commerce_vente'], profile: { studyLevel: 'sans_diplome', experience: 'aucune', twoYearPlan: 'emploi' } }));
    expect(result.adapted).toBe(true);
    expect(codes(result)).not.toContain('D1214');
  });

  it('« Autre » seul et un code inconnu reviennent à ne rien déclarer', () => {
    expect(codes(computeCareerPaths(inputs({ declaredSectors: ['autre'] })))).toEqual(codes(computeCareerPaths(inputs())));
    expect(codes(computeCareerPaths(inputs({ declaredSectors: ['inconnu'] })))).toEqual(codes(computeCareerPaths(inputs())));
  });
});

describe('pistes métiers : ni projet ni secteur', () => {
  it('métiers d’entrée de tous horizons, d’après les points d’appui, chacun avec ce qui en rapproche', () => {
    const result = computeCareerPaths(inputs());
    expect(result.paths.length).toBe(3);
    expect(result.paths.every((path) => path.basis === 'strengths' && path.anchors.length > 0)).toBe(true);
    for (const path of result.paths) expect(GENERAL_STARTER_FICHES).toContain(path.ficheCode);
    expect(result.paths[0]!.anchors[0]!.happiSkills.length).toBeGreaterThan(0);
  });

  it('déterministe, sans aucun score exposé, avec la source, la version et les points d’appui utilisés', () => {
    const first = computeCareerPaths(inputs({ ambitions: 'Vente', declaredSectors: ['sport_animation'] }));
    expect(computeCareerPaths(inputs({ ambitions: 'Vente', declaredSectors: ['sport_animation'] }))).toEqual(first);
    expect(JSON.stringify(first)).not.toMatch(/"(rank|score|coverage|weight)"/);
    expect(first).toMatchObject({ engineVersion: 'pistes-2.0', source: 'ROME 4.0 (France Travail), version 26M10', strengths: ["Esprit d'équipe", 'Autonomie', 'Leadership'] });
  });
});

describe('correspondance secteurs du questionnaire ↔ ROME', () => {
  it('couvre chaque secteur du questionnaire sauf « Autre », avec des préfixes ROME valides', () => {
    for (const [code, prefixes] of Object.entries(SECTOR_ROME_PREFIXES)) {
      if (code === 'autre') expect(prefixes).toEqual([]);
      else expect(prefixes.length).toBeGreaterThan(0);
      for (const prefix of prefixes) expect(prefix).toMatch(/^[A-N]([0-9]{2})?$/);
    }
  });

  it('chaque secteur sauf « Autre » a des métiers d’entrée, codés comme des fiches ROME', () => {
    for (const [code, fiches] of Object.entries(SECTOR_STARTER_FICHES)) {
      if (code === 'autre') expect(fiches).toEqual([]);
      else expect(fiches.length).toBeGreaterThanOrEqual(2);
      for (const fiche of fiches) expect(fiche).toMatch(/^[A-N][0-9]{4}$/);
    }
  });
});

describe('pistes métiers : choix du formateur', () => {
  it('construit la piste d’une fiche choisie : famille, intitulé principal d’abord, savoir-être rejoignant les points d’appui', () => {
    const path = careerPathForFiche(inputs(), 'N1301');
    expect(path).toEqual({
      basis: 'chosen',
      domain: { code: 'N', label: 'Transport et Logistique' },
      subdomain: { code: 'N13', label: "Personnel d'encadrement de la logistique" },
      ficheCode: 'N1301',
      examples: ['Chef / Cheffe d’équipe logistique'],
      anchors: [
        { code: '6D102', label: SE_LABELS['6D102'], happiSkills: ["Esprit d'équipe"] },
        { code: '6D108', label: SE_LABELS['6D108'], happiSkills: ['Autonomie'] },
      ],
    });
  });

  it('accepte une fiche sans lien avec les points d’appui, et refuse une fiche inconnue', () => {
    expect(careerPathForFiche(inputs({ mappings: [] }), 'K1303')?.anchors).toEqual([]);
    expect(careerPathForFiche(inputs(), 'Z9999')).toBeNull();
  });

  it('remplace seulement les emplacements choisis, sans toucher aux pistes calculées', () => {
    const computed = computeCareerPaths(inputs({ declaredSectors: ['commerce_vente'] }));
    const chosen = careerPathForFiche(inputs(), 'K1303')!;
    const merged = effectiveCareerPaths(computed, [null, chosen])!;
    expect(merged.paths.map((path) => path.ficheCode)).toEqual([computed.paths[0]!.ficheCode, 'K1303', computed.paths[2]!.ficheCode]);
    expect(computed.paths[1]!.ficheCode).not.toBe('K1303');
    expect(effectiveCareerPaths(computed, [])).toBe(computed);
  });

  it('propose les métiers choisis même quand aucune piste n’a pu être calculée', () => {
    const chosen = careerPathForFiche(inputs(), 'K1303')!;
    const unavailable = computeCareerPaths(inputs({ mappings: [] }));
    expect(effectiveCareerPaths(unavailable, [chosen])).toMatchObject({ status: 'ok', reason: null, paths: [chosen] });
    expect(effectiveCareerPaths(null, [null, null, chosen])).toMatchObject({ status: 'ok', paths: [chosen] });
  });
});
