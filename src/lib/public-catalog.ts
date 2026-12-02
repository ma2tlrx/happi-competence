import 'server-only';

import { createClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';

import type { Database } from '@/lib/supabase/database.types';
import { isSupabaseConfigured } from '@/lib/supabase/env';

export type PublicSkill = { code: string; name: string; description: string | null; sessions?: number[] };
export type PublicCategory = { code: string; name: string; description: string | null; skills: PublicSkill[] };
export type PublicFramework = {
  code: string;
  name: string;
  short_name: string;
  description: string | null;
  scale_min: number;
  scale_max: number;
  is_provisional: boolean;
  levels: { value: number; label: string }[];
  categories: PublicCategory[];
};
export type PublicSession = { number: number; title: string; summary: string | null; is_provisional: boolean };
export type PublicCatalog = {
  program: {
    name: string;
    description: string | null;
    sessions_count: number;
    session_duration_minutes: number;
    min_group_size: number;
    max_group_size: number;
    sessions: PublicSession[];
  } | null;
  frameworks: PublicFramework[];
  settings: Record<string, unknown>;
};

const EMPTY: PublicCatalog = { program: null, frameworks: [], settings: {} };

/** Durée de conservation du catalogue public côté serveur : ces contenus changent rarement (programme, référentiels, textes). */
export const PUBLIC_CATALOG_TTL_SECONDS = 300;

/** Lecture réelle (anonyme : aucune donnée personnelle). Lève une erreur en cas d'échec pour ne JAMAIS mettre un échec en cache. */
async function fetchPublicCatalog(): Promise<PublicCatalog> {
  const supabase = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await supabase.rpc('get_public_catalog');
  if (error || !data) throw new Error(error?.message ?? 'catalogue vide');
  const catalog = data as unknown as PublicCatalog;
  return { program: catalog.program ?? null, frameworks: catalog.frameworks ?? [], settings: catalog.settings ?? {} };
}

/** Même lecture, conservée 5 minutes sur le serveur : la page d'accueil et les pages publiques n'attendent plus la base à chaque visite. */
const cachedCatalog = unstable_cache(fetchPublicCatalog, ['public-catalog-v1'], { revalidate: PUBLIC_CATALOG_TTL_SECONDS, tags: ['public-catalog'] });

/**
 * Programme, référentiels publiés et paramètres publics, lus via la fonction
 * get_public_catalog (seule porte ouverte au rôle anonyme). Mis en cache 5 minutes (une modification faite par
 * l'administrateur apparaît donc au plus tard 5 minutes après) ; en cas d'échec, un catalogue vide est renvoyé et rien n'est mis en cache.
 */
export const getPublicCatalog = cache(async (): Promise<PublicCatalog> => {
  if (!isSupabaseConfigured()) return EMPTY;
  try {
    return await cachedCatalog();
  } catch (cause) {
    console.error('Catalogue public indisponible', cause instanceof Error ? cause.message : cause);
    return EMPTY;
  }
});

export function frameworkByCode(catalog: PublicCatalog, code: string) {
  return catalog.frameworks.find((framework) => framework.code === code) ?? null;
}

export function settingString(catalog: PublicCatalog, key: string): string {
  const value = catalog.settings[key];
  return typeof value === 'string' ? value : '';
}

export function settingList(catalog: PublicCatalog, key: string): string[] {
  const value = catalog.settings[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}
