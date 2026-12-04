'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';

import { chooseCareerPath, romeFicheOptions, searchRomeFicheCodes } from '@/app/formateur/participants/[id]/bilan/actions';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import { Badge, Notice } from '@/components/ui/primitives';
import { CAREER_PATHS_COUNT, type CareerPaths, type ChosenCareerPath } from '@/lib/career-paths/model';
import type { RomeFicheOption } from '@/lib/career-paths/load';

function fold(text: string): string {
  return text.toLocaleLowerCase('fr').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Les trois pistes métiers du brouillon : la recommandation du moteur reste proposée par défaut,
 * et le formateur peut la remplacer par n'importe quelle fiche ROME (liste groupée par domaine
 * professionnel, avec recherche). Le choix est enregistré avec le brouillon.
 */
export function CareerPathPicker({
  reportId,
  recommended,
  choices,
  onChange,
}: {
  reportId: string;
  recommended: CareerPaths | null | undefined;
  choices: (ChosenCareerPath | null)[];
  onChange: (choices: (ChosenCareerPath | null)[]) => void;
}) {
  const [fiches, setFiches] = useState<RomeFicheOption[] | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Résultat de la recherche serveur (toutes les appellations) ; null : pas encore reçu.
  const [found, setFound] = useState<{ query: string; codes: Set<string> } | null>(null);
  const [pending, startTransition] = useTransition();
  const engine = recommended?.status === 'ok' ? recommended.paths : [];

  const setSlot = (index: number, path: ChosenCareerPath | null) => {
    const next = Array.from({ length: CAREER_PATHS_COUNT }, (_, slot) => choices[slot] ?? null);
    next[index] = path;
    // Pas de tableau de « null » inutile dans les réglages enregistrés.
    onChange(next.some(Boolean) ? next : []);
  };

  const open = (index: number) => {
    setEditing(index);
    setQuery('');
    setSelected('');
    setError(null);
    if (!fiches)
      startTransition(async () => {
        const result = await romeFicheOptions();
        if (result?.ok && result.data) setFiches(result.data.fiches);
        else setError(result?.message ?? 'Le référentiel des métiers n’est pas disponible.');
      });
  };

  const confirm = (index: number) => {
    if (!selected) return;
    const shown = Array.from({ length: CAREER_PATHS_COUNT }, (_, slot) => (slot === index ? null : (choices[slot] ?? engine[slot] ?? null)));
    if (shown.some((path) => path?.ficheCode === selected)) {
      setError('Ce métier est déjà proposé dans une autre piste.');
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await chooseCareerPath(reportId, selected);
      if (result?.ok && result.data) {
        setSlot(index, result.data.path);
        setEditing(null);
      } else setError(result?.message ?? 'Fiche métier introuvable.');
    });
  };

  useEffect(() => {
    const text = query.trim();
    if (!text || !fiches) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await searchRomeFicheCodes(text);
      if (!cancelled && result?.ok && result.data) setFound({ query: text, codes: new Set(result.data.codes) });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, fiches]);

  const groups = useMemo(() => {
    const text = query.trim();
    const words = fold(text).split(/[^a-z0-9]+/).filter(Boolean);
    const server = found && found.query === text ? found.codes : null;
    const map = new Map<string, { label: string; fiches: RomeFicheOption[] }>();
    for (const fiche of fiches ?? []) {
      // En attendant la recherche serveur : intitulé principal, code et domaine seulement.
      const match = !words.length || (server ? server.has(fiche.code) : words.every((word) => fold(`${fiche.code} ${fiche.title} ${fiche.subdomainLabel}`).includes(word)));
      if (!match) continue;
      const group = map.get(fiche.subdomain) ?? { label: `${fiche.subdomain} · ${fiche.subdomainLabel}`, fiches: [] };
      group.fiches.push(fiche);
      map.set(fiche.subdomain, group);
    }
    return [...map.values()];
  }, [fiches, query, found]);
  const matches = groups.reduce((sum, group) => sum + group.fiches.length, 0);

  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 font-display text-base font-semibold">Pistes métiers</legend>
      <p className="text-sm text-ink-muted">
        Trois pistes sont recommandées d’après les points d’appui et le parcours de la personne. Si l’une ne convient pas, remplacez-la par une autre fiche métier
        de France Travail (ROME). Enregistrez le bilan pour mettre à jour l’aperçu.
      </p>
      <ul className="space-y-3">
        {Array.from({ length: CAREER_PATHS_COUNT }, (_, index) => {
          const chosen = choices[index] ?? null;
          const current = chosen ?? engine[index] ?? null;
          const labelId = `career-slot-${index}`;
          return (
            <li key={index} className="rounded-md border border-line p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p id={labelId} className="text-sm text-ink-muted">
                    Piste {index + 1}{' '}
                    {chosen ? <Badge variant="orange">Choisie par vous</Badge> : current ? <Badge variant="success">Recommandée</Badge> : null}
                  </p>
                  {current ? (
                    <>
                      <p className="mt-1 font-semibold text-petrol-900">{current.subdomain.label}</p>
                      <p className="text-sm">
                        Fiche {current.ficheCode}
                        {current.examples.length ? ` : ${current.examples.join(' ; ')}` : ''}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-sm">Aucune piste recommandée : vous pouvez choisir un métier.</p>
                  )}
                </div>
                {editing !== index ? (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => open(index)} aria-describedby={labelId}>
                      {current ? 'Changer de métier' : 'Choisir un métier'}
                    </Button>
                    {chosen ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setSlot(index, null)} aria-describedby={labelId}>
                        {engine[index] ? 'Revenir à la recommandation' : 'Retirer'}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
              {editing === index ? (
                <div className="mt-3 space-y-2">
                  <label className="block text-sm font-semibold" htmlFor={`career-search-${index}`}>
                    Rechercher une fiche métier
                  </label>
                  <Input
                    id={`career-search-${index}`}
                    value={query}
                    placeholder="Ex. caissier, aide à domicile, D1106…"
                    onChange={(event) => setQuery(event.target.value)}
                    disabled={!fiches}
                  />
                  <label className="block text-sm font-semibold" htmlFor={`career-select-${index}`}>
                    Fiches ROME {fiches ? `(${matches})` : ''}
                  </label>
                  <Select
                    id={`career-select-${index}`}
                    className="h-auto py-1"
                    size={10}
                    value={selected}
                    onChange={(event) => setSelected(event.target.value)}
                    disabled={!fiches}
                  >
                    {!fiches ? <option value="">Chargement des fiches…</option> : null}
                    {groups.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.fiches.map((fiche) => (
                          <option key={fiche.code} value={fiche.code}>
                            {fiche.code} · {fiche.title}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                  {error ? <Notice variant="danger">{error}</Notice> : null}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => confirm(index)} disabled={!selected || pending}>
                      {pending ? 'Patientez…' : 'Choisir ce métier'}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
                      Annuler
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
