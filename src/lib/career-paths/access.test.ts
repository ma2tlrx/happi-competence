import { describe, expect, it } from 'vitest';

import { accessRule, isManagement, requiredRank } from './access';

describe('accessibilité d’un métier selon le parcours', () => {
  it('estime le niveau d’études demandé à partir de l’intitulé', () => {
    expect(requiredRank('Ingénieur / Ingénieure biomédical')).toBe(5);
    expect(requiredRank('Médecin généraliste')).toBe(5);
    expect(requiredRank('Directeur / Directrice de magasin')).toBe(5);
    expect(requiredRank('Chef / Cheffe de laboratoire d’analyses')).toBe(3);
    expect(requiredRank('Responsable de rayon')).toBe(3);
    expect(requiredRank('Chef / Cheffe d’équipe logistique')).toBe(0);
    expect(requiredRank('Vendeur / Vendeuse en prêt-à-porter')).toBe(0);
    expect(requiredRank('Agent / Agente de laboratoire')).toBe(0);
  });

  it('repère les postes d’encadrement', () => {
    expect(isManagement('Responsable de rayon')).toBe(true);
    expect(isManagement('Chef / Cheffe d’équipe logistique')).toBe(true);
    expect(isManagement('Animateur / Animatrice de loisirs')).toBe(false);
  });

  it('sans diplôme : aucun métier d’études supérieures, ni de laboratoire à diriger', () => {
    const rule = accessRule({
      studyLevel: 'sans_diplome',
      experience: 'aucune',
      twoYearPlan: 'emploi',
    });
    expect(rule.adapted).toBe(true);
    expect(rule.accessible('Chef / Cheffe de laboratoire biologique')).toBe(false);
    expect(rule.accessible('Ingénieur / Ingénieure de recherche')).toBe(false);
    expect(rule.accessible('Agent / Agente de laboratoire')).toBe(true);
    // Encadrement de proximité, mais aucune expérience déclarée.
    expect(rule.accessible('Superviseur / Superviseuse de plateau')).toBe(false);
    expect(rule.accessible('Chef / Cheffe d’équipe logistique')).toBe(true);
  });

  it('un projet d’études élargit d’un niveau', () => {
    const work = accessRule({
      studyLevel: 'bac_pro',
      experience: 'autre_domaine',
      twoYearPlan: 'emploi',
    });
    const study = accessRule({
      studyLevel: 'bac_pro',
      experience: 'autre_domaine',
      twoYearPlan: 'etudes',
    });
    expect(work.accessible('Responsable de rayon')).toBe(true);
    expect(work.accessible('Ingénieur / Ingénieure qualité')).toBe(false);
    expect(
      accessRule({
        studyLevel: 'cap',
        experience: null,
        twoYearPlan: 'emploi',
      }).accessible('Responsable de rayon'),
    ).toBe(false);
    expect(
      accessRule({
        studyLevel: 'cap',
        experience: null,
        twoYearPlan: 'etudes',
      }).accessible('Responsable de rayon'),
    ).toBe(true);
    expect(study.accessible('Ingénieur / Ingénieure qualité')).toBe(false);
  });

  it('parcours inconnu : seuls les métiers à études longues sont écartés', () => {
    const rule = accessRule(null);
    expect(rule.adapted).toBe(false);
    expect(rule.accessible('Médecin généraliste')).toBe(false);
    expect(rule.accessible('Pharmacien / Pharmacienne')).toBe(false);
    expect(rule.accessible('Responsable de rayon')).toBe(true);
    expect(rule.difficulty('Médecin généraliste')).toBeGreaterThan(rule.difficulty('Agent / Agente d’accueil'));
  });
});
