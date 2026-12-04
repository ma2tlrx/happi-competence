import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderToBuffer } from '@react-pdf/renderer';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { CAREER_PATHS_FIXTURE, CAREER_PATHS_UNAVAILABLE_FIXTURE } from '@/lib/career-paths/fixtures';
import { buildReportData } from '@/lib/report/build';
import { reportOptionsSchema, type ReportContent } from '@/lib/report/content';
import { fixtureContent, fixturePassport } from '@/lib/report/fixtures';

import { SynthesisDocument } from './synthesis-document';

const out = process.env.REPORT_PDF_OUT;
const pages = (buffer: Buffer) => (buffer.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

/** Toutes les compétences observées, avec une auto-évaluation sur la même échelle. */
function passport() {
  const ct = Object.fromEntries(
    [
      'relationnel',
      'esprit_d_equipe',
      'comprehension',
      'adaptabilite',
      'gestion_des_priorites',
      'gestion_du_stress',
      'leadership',
      'force_de_proposition',
      'organisation',
      'implication',
      'analyse_des_problemes',
      'curiosite',
      'autonomie',
      'respect_des_delais',
      'polyvalence',
      'respect_des_consignes',
      'professionnalisme',
      'rigueur',
    ].map((code, index) => [
      code,
      [
        [1 + (index % 5), 1 + (index % 5), 'Commentaire du formateur.'],
        [3, 2 + (index % 4)],
      ],
    ]),
  );
  const hbs = Object.fromEntries(
    [
      'cooperation',
      'sensibilite_sociale',
      'adaptation_relationnelle',
      'planification',
      'arbitrage',
      'raisonnement_logique',
      'synthese',
      'auto_evaluation',
      'auto_regulation',
      'traitement_de_l_information',
      'projection',
    ].map((code, index) => [code, [[1 + (index % 5), 1 + (index % 4)]]]),
  );
  const result = fixturePassport({ attended: [1, 2, 3, 4, 5], evaluated: [1, 2, 3, 4, 5], ct: ct as never, hbs: hbs as never });
  for (const framework of result.frameworks) {
    framework.selfComparable = true;
    framework.skills.forEach((skill, index) => (skill.selfValue = 1 + (index % 4)));
  }
  return result;
}

function longContent(content: ReportContent): ReportContent {
  const huge = (text: string) => `${text} `.repeat(40);
  return {
    ...content,
    introduction: huge(content.introduction),
    profile: { summary: huge(content.profile.summary), traits: content.profile.traits.map(huge) },
    frameworks: content.frameworks.map((item) => ({ ...item, summary: huge(item.summary) })),
    skills: content.skills.map((item) => ({ ...item, observed: huge(item.observed) })),
    recommendations: [...content.recommendations, ...content.recommendations].map((item) => ({ ...item, action: huge(item.action), goal: huge(item.goal) })),
    conclusion: huge(content.conclusion),
    closing: huge(content.closing),
    limits: huge(content.limits),
  };
}

describe('synthèse du bilan en 5 pages', () => {
  const data = buildReportData(passport(), new Map(), new Date('2026-07-01T10:00:00Z'));
  const meta = { version: 2, status: 'final' as 'final' | 'draft', finalizedAt: '2026-07-02T10:00:00Z', contentSource: 'ai_edited' as const };
  const options = reportOptionsSchema.parse({ structureName: 'Mission Locale d’exemple' });

  it.each([
    ['complet', fixtureContent(data), CAREER_PATHS_FIXTURE, 'final'],
    ['textes-tres-longs', longContent(fixtureContent(data, true)), { ...CAREER_PATHS_FIXTURE, adapted: true }, 'final'],
    ['sans-texte-brouillon', null, CAREER_PATHS_UNAVAILABLE_FIXTURE, 'draft'],
    ['ancien-bilan-sans-pistes', fixtureContent(data), undefined, 'final'],
  ] as const)(
    'tient en exactement 5 pages : %s',
    async (name, content, careerPaths, status) => {
      const buffer = await renderToBuffer(createElement(SynthesisDocument, { data: { ...data, careerPaths }, content, options, meta: { ...meta, status } }) as never);
      expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
      expect(pages(buffer)).toBe(5);
      if (out) writeFileSync(join(out, `synthese-${name}.pdf`), buffer);
    },
    60_000,
  );

  it('tient en 5 pages avec des métiers choisis par le formateur', async () => {
    const chosen = { ...CAREER_PATHS_FIXTURE.paths[0]!, basis: 'chosen' as const, ficheCode: 'D1106', anchors: [] };
    const withChoices = reportOptionsSchema.parse({ careerPathChoices: [null, chosen, chosen] });
    const buffer = await renderToBuffer(createElement(SynthesisDocument, { data: { ...data, careerPaths: CAREER_PATHS_UNAVAILABLE_FIXTURE }, content: null, options: withChoices, meta }) as never);
    expect(pages(buffer)).toBe(5);
  }, 60_000);

  it('tient aussi en 5 pages sans aucune donnée', async () => {
    const empty = buildReportData(fixturePassport({ withGroup: false }), new Map(), new Date('2026-07-01T10:00:00Z'));
    const buffer = await renderToBuffer(createElement(SynthesisDocument, { data: empty, content: null, options, meta: { ...meta, status: 'draft' } }) as never);
    expect(pages(buffer)).toBe(5);
  }, 60_000);
});
