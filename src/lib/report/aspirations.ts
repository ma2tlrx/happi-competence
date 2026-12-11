import { APTITUDES, EXPERIENCES, SECTORS, SITUATIONS, STUDY_LEVELS, TWO_YEAR_PLANS } from '@/lib/intake/codes';

import type { ReportAspirations } from './model';

/** Réponses du questionnaire d'accueil utiles au bilan (colonnes de participant_intakes). */
export type IntakeAnswers = {
  situation: string | null;
  study_level: string | null;
  study_field: string | null;
  experience: string | null;
  experience_detail: string | null;
  sectors: string[] | null;
  ambitions: string | null;
  two_year_plan: string | null;
  aptitude_punctuality: number | null;
  aptitude_motivation: number | null;
  aptitude_communication: number | null;
  aptitude_initiative: number | null;
  completed_at: string | null;
};

export const INTAKE_ANSWER_COLUMNS =
  'situation, study_level, study_field, experience, experience_detail, sectors, ambitions, two_year_plan, aptitude_punctuality, aptitude_motivation, aptitude_communication, aptitude_initiative, completed_at';

const label = (table: Record<string, string>, code: string | null) => (code ? (table[code] ?? null) : null);

/**
 * Ce que la personne a déclaré à l'accueil, en clair : projet, secteurs visés, ambitions écrites,
 * situation, études, expérience et auto-positionnement. Nul si rien d'utile n'a été répondu.
 */
export function toAspirations(row: IntakeAnswers | null): ReportAspirations | null {
  if (!row) return null;
  const aptitudes: { name: string; value: number }[] = [];
  for (const key of Object.keys(APTITUDES) as (keyof typeof APTITUDES)[]) {
    const value = row[key];
    if (typeof value === 'number') aptitudes.push({ name: APTITUDES[key], value });
  }
  const aspirations: ReportAspirations = {
    twoYearPlan: label(TWO_YEAR_PLANS, row.two_year_plan),
    undecided: row.two_year_plan === 'ne_sait_pas',
    sectors: (row.sectors ?? []).map((code) => label(SECTORS, code)).filter((value): value is string => Boolean(value)),
    ambitions: row.ambitions?.trim() || null,
    situation: label(SITUATIONS, row.situation),
    studyLevel: label(STUDY_LEVELS, row.study_level),
    studyField: row.study_field?.trim() || null,
    experience: label(EXPERIENCES, row.experience),
    experienceDetail: row.experience_detail?.trim() || null,
    aptitudes,
    completed: Boolean(row.completed_at),
  };
  const empty = !aspirations.twoYearPlan && !aspirations.sectors.length && !aspirations.ambitions && !aptitudes.length;
  return empty ? null : aspirations;
}
