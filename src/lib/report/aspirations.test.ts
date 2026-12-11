import { describe, expect, it } from 'vitest';

import { toAspirations, type IntakeAnswers } from './aspirations';

const base: IntakeAnswers = {
  situation: 'demandeur_emploi',
  study_level: 'cap',
  study_field: ' Vente ',
  experience: 'autre_domaine',
  experience_detail: null,
  sectors: ['sante_social', 'commerce_vente'],
  ambitions: '  Travailler auprès des personnes âgées.  ',
  two_year_plan: 'emploi',
  aptitude_punctuality: 5,
  aptitude_motivation: null,
  aptitude_communication: 3,
  aptitude_initiative: null,
  completed_at: '2026-11-30T10:00:00Z',
};

describe('questionnaire d’accueil dans le bilan', () => {
  it('traduit les réponses en clair', () => {
    expect(toAspirations(base)).toEqual({
      twoYearPlan: 'Être en emploi dans mon domaine cible',
      undecided: false,
      sectors: ['Santé & social', 'Commerce & vente'],
      ambitions: 'Travailler auprès des personnes âgées.',
      situation: 'Demandeur(se) d’emploi',
      studyLevel: 'CAP',
      studyField: 'Vente',
      experience: 'Oui, dans un autre domaine',
      experienceDetail: null,
      aptitudes: [{ name: 'Ponctualité', value: 5 }, { name: 'Communication', value: 3 }],
      completed: true,
    });
  });

  it('repère un projet indécis', () => {
    expect(toAspirations({ ...base, two_year_plan: 'ne_sait_pas' })!.undecided).toBe(true);
  });

  it('ignore un questionnaire absent ou sans réponse utile', () => {
    expect(toAspirations(null)).toBeNull();
    expect(
      toAspirations({ ...base, sectors: [], ambitions: ' ', two_year_plan: null, aptitude_punctuality: null, aptitude_communication: null }),
    ).toBeNull();
  });
});
