import 'server-only';

import type { ReportData } from '@/lib/report/model';
import type { ServerClient } from '@/lib/supabase/server';

import { careerPathForFiche, computeCareerPaths, type CareerPathsInputs, type LinkType, type RomeReference } from './engine';
import type { CareerPaths, ChosenCareerPath } from './model';

/** Référentiel externe des savoir-être (import `rome_savoir_etre`, voir docs/referentiels-publics.md). */
export const ROME_SAVOIR_ETRE_SOURCE = 'rome_savoir_etre';
const PAGE = 1000;

/**
 * Lit toutes les lignes d'une requête paginée et triée. On avance du nombre de lignes réellement reçues
 * et on s'arrête sur une page vide : correct même si le serveur plafonne les pages sous 1 000 lignes.
 */
async function readAll<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[] | null> {
  const rows: T[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await fetchPage(from, from + PAGE - 1);
    if (error || !data) return null;
    if (data.length === 0) return rows;
    rows.push(...data);
    from += data.length;
  }
}

async function loadReference(supabase: ServerClient): Promise<RomeReference | null> {
  const [domains, fiches, links] = await Promise.all([
    readAll((from, to) => supabase.from('rome_domains').select('code, label').order('code').range(from, to)),
    readAll((from, to) => supabase.from('rome_fiches').select('code, appellations').order('code').range(from, to)),
    readAll((from, to) => supabase.from('rome_fiche_savoir_etre').select('fiche_code, savoir_etre_code').order('fiche_code').order('savoir_etre_code').range(from, to)),
  ]);
  if (!domains || !fiches || !links) return null;
  const savoirEtre = new Map<string, string[]>();
  for (const link of links) savoirEtre.set(link.fiche_code, [...(savoirEtre.get(link.fiche_code) ?? []), link.savoir_etre_code]);
  return {
    domains: Object.fromEntries(domains.map((domain) => [domain.code, domain.label])),
    fiches: fiches.map((fiche) => ({ code: fiche.code, appellations: fiche.appellations ?? [], savoirEtre: savoirEtre.get(fiche.code) ?? [] })),
  };
}

type MappingRow = {
  skill_code: string;
  link_type: string;
  frameworks: { code: string } | null;
  external_skills: { code: string; label: string; external_frameworks: { code: string; name: string; version: string; publisher: string } | null } | null;
};

/** Correspondances validées vers les savoir-être ROME (paginées et filtrées par la base). */
async function loadMappings(supabase: ServerClient): Promise<{ mappings: CareerPathsInputs['mappings']; source: string } | null> {
  const rows = await readAll((from, to) =>
    supabase
      .from('skill_mappings')
      .select('id, skill_code, link_type, frameworks!inner ( code ), external_skills!inner ( code, label, external_frameworks!inner ( code, name, version, publisher ) )')
      .eq('status', 'validated')
      .eq('external_skills.external_frameworks.code', ROME_SAVOIR_ETRE_SOURCE)
      .in('link_type', ['equivalent', 'close', 'partial'])
      .order('id')
      .range(from, to),
  );
  if (!rows) return null;
  const rome = (rows as unknown as MappingRow[]).filter((row) => row.external_skills?.external_frameworks?.code === ROME_SAVOIR_ETRE_SOURCE);
  const sourceRow = rome[0]?.external_skills?.external_frameworks;
  return {
    mappings: rome.flatMap((row) =>
      row.frameworks && row.external_skills && ['equivalent', 'close', 'partial'].includes(row.link_type)
        ? [{ frameworkCode: row.frameworks.code, skillCode: row.skill_code, savoirEtreCode: row.external_skills.code, savoirEtreLabel: row.external_skills.label, linkType: row.link_type as LinkType }]
        : [],
    ),
    source: sourceRow ? `${sourceRow.name} (${sourceRow.publisher}), ${sourceRow.version}` : 'ROME 4.0 (France Travail)',
  };
}

function frameworksOf(data: ReportData): CareerPathsInputs['frameworks'] {
  return data.frameworks.map((framework) => ({
    code: framework.code,
    insufficient: framework.highlights.insufficient,
    strengths: framework.highlights.strengths,
    skills: framework.skills.map((skill) => ({ code: skill.code, name: skill.name })),
  }));
}

/**
 * Pistes métiers d'un bilan, calculées sous les droits de l'appelant (formateur du participant ou
 * administrateur). En cas d'erreur de lecture, renvoie null : le bilan se génère sans la section.
 */
export async function loadCareerPaths(supabase: ServerClient, participantId: string, data: ReportData): Promise<CareerPaths | null> {
  try {
    const [loaded, intakeResult, reference] = await Promise.all([
      loadMappings(supabase),
      supabase.from('participant_intakes').select('sectors, study_level, experience, two_year_plan, ambitions').eq('participant_id', participantId).maybeSingle(),
      loadReference(supabase),
    ]);
    // Une erreur de lecture ne doit pas être figée dans un bilan immuable : la section est alors omise.
    if (!loaded || intakeResult.error || !reference) return null;
    return computeCareerPaths({
      frameworks: frameworksOf(data),
      mappings: loaded.mappings,
      reference,
      declaredSectors: intakeResult.data?.sectors ?? [],
      ambitions: intakeResult.data?.ambitions ?? null,
      profile: intakeResult.data ? { studyLevel: intakeResult.data.study_level, experience: intakeResult.data.experience, twoYearPlan: intakeResult.data.two_year_plan } : null,
      source: loaded.source,
    });
  } catch (error) {
    console.error('Pistes métiers indisponibles', error instanceof Error ? error.message : 'erreur inconnue');
    return null;
  }
}

/** Piste construite à partir d'une fiche ROME choisie par le formateur (null : fiche inconnue ou lecture impossible). */
export async function loadChosenCareerPath(supabase: ServerClient, data: ReportData, ficheCode: string): Promise<ChosenCareerPath | null> {
  const [loaded, reference] = await Promise.all([loadMappings(supabase), loadReference(supabase)]);
  if (!reference) return null;
  return careerPathForFiche({ frameworks: frameworksOf(data), mappings: loaded?.mappings ?? [], reference }, ficheCode);
}

export type RomeFicheOption = { code: string; title: string; subdomain: string; subdomainLabel: string };

function fold(text: string): string {
  return text.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Index des fiches ROME pour la liste de choix du formateur. Référentiel public, identique pour tous
 * et rarement mis à jour : gardé une heure en mémoire du serveur (la recherche porte sur toutes les
 * appellations, soit plusieurs milliers d'intitulés, qu'on n'envoie pas au navigateur).
 */
let romeIndex: { at: number; fiches: (RomeFicheOption & { search: string })[] } | null = null;
const ROME_INDEX_TTL = 60 * 60 * 1000;

async function romeFicheIndex(supabase: ServerClient) {
  if (romeIndex && Date.now() - romeIndex.at < ROME_INDEX_TTL) return romeIndex.fiches;
  const [domains, fiches] = await Promise.all([
    readAll((from, to) => supabase.from('rome_domains').select('code, label').order('code').range(from, to)),
    readAll((from, to) => supabase.from('rome_fiches').select('code, appellations').order('code').range(from, to)),
  ]);
  if (!domains || !fiches?.length) return null;
  const labels = new Map(domains.map((domain) => [domain.code, domain.label]));
  const index = fiches.map((fiche) => {
    const subdomain = fiche.code.slice(0, 3);
    const subdomainLabel = labels.get(subdomain) ?? subdomain;
    const appellations = fiche.appellations ?? [];
    return {
      code: fiche.code,
      title: appellations[0]?.trim() || fiche.code,
      subdomain,
      subdomainLabel,
      search: fold([fiche.code, subdomainLabel, ...appellations].join(' ')),
    };
  });
  romeIndex = { at: Date.now(), fiches: index };
  return index;
}

/** Toutes les fiches ROME (intitulé principal, domaine professionnel), pour la liste de choix du formateur. */
export async function listRomeFiches(supabase: ServerClient): Promise<RomeFicheOption[] | null> {
  const index = await romeFicheIndex(supabase);
  return index?.map(({ code, title, subdomain, subdomainLabel }) => ({ code, title, subdomain, subdomainLabel })) ?? null;
}

/** Codes des fiches dont une appellation, le code ou le domaine contient tous les mots cherchés. */
export async function searchRomeFiches(supabase: ServerClient, query: string): Promise<string[] | null> {
  const words = fold(query).split(/[^a-z0-9]+/).filter(Boolean);
  const index = await romeFicheIndex(supabase);
  if (!index) return null;
  return index.filter((fiche) => words.every((word) => fiche.search.includes(word))).map((fiche) => fiche.code);
}
