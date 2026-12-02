'use client';

import { Plus, TriangleAlert, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { dessinApi, type DrawView, type ObservationRow } from '@/lib/jeux/dessin/client';
import { BEHAVIORS, NOTE_MAX, TONES, behaviorLabel, type Tone } from '@/lib/jeux/dessin/observation';
import type { DrawerKpis, PlayerKpis } from '@/lib/jeux/dessin/stats';
import { cn } from '@/lib/utils';

import { ColorTag } from './plan';

const seconds = (ms: number | null) => (ms === null ? '—' : `${Math.round(ms / 1000)} s`);

/** Indicateurs d'un dessinateur ou du communicant, en une ligne lisible (pas de score : des repères pour le débriefing). */
export function KpiLine({ kpis }: { kpis: PlayerKpis | undefined }) {
  if (!kpis) return null;
  if (kpis.role === 'communicant') {
    return (
      <dl className="grid grid-cols-3 gap-2 text-center text-xs">
        <Kpi label="Répartition" value={seconds(kpis.assignMs)} />
        <Kpi label="Changements" value={String(kpis.reassignments)} />
        <Kpi label="Durée du dessin" value={seconds(kpis.drawingMs)} />
      </dl>
    );
  }
  const d: DrawerKpis = kpis;
  return (
    <dl className="grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-4">
      <Kpi label="Traits" value={String(d.fromStrokes.strokes)} />
      <Kpi label="Retours arrière" value={String(d.reported.undos)} />
      <Kpi label="Effacements" value={String(d.reported.clears)} />
      <Kpi label="Plan occupé" value={`${Math.round(d.fromStrokes.coverage * 100)} %`} />
      <Kpi label="Temps actif" value={d.activeShare === null ? '—' : `${Math.round(d.activeShare * 100)} %`} />
      <Kpi label="1er trait" value={seconds(d.reported.firstStrokeMs)} />
      <Kpi label="Pause max" value={seconds(d.reported.longestPauseMs || null)} />
      <Kpi label="Envoi" value={seconds(d.submittedAfterMs)} />
    </dl>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-white/10 px-2 py-1.5">
      <dt className="text-[0.7rem] leading-tight text-white/60">{label}</dt>
      <dd className="font-mono text-sm font-semibold tabular-nums text-white">{value}</dd>
    </div>
  );
}

/**
 * Panneau d'observation de l'animateur : pour chaque joueur de la manche, indicateurs en direct et comportements à relever
 * en un clic (point fort ou à travailler, note libre). Aide à l'observation : aucun score, rien n'est visible des joueurs.
 */
export function ObservationPanel({ gameId, game }: { gameId: string; game: DrawView }) {
  const round = game.round;
  const [rows, setRows] = useState<ObservationRow[]>([]);
  const [tone, setTone] = useState<Tone>('strength');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const result = await dessinApi.observations(gameId);
    if (result.ok) setRows(result.data.observations);
  }, [gameId]);

  useEffect(() => {
    let off = false;
    dessinApi.observations(gameId).then((result) => { if (!off && result.ok) setRows(result.data.observations); });
    return () => { off = true; };
  }, [gameId]);

  if (!round || game.status === 'lobby' || game.status === 'game_over') return null;
  const nick = (id: string | null) => game.players.find((player) => player.id === id)?.nickname ?? 'Joueur';
  const roleOf = (id: string) => (id === round.communicatorId ? ('communicant' as const) : ('drawer' as const));
  const participants = game.players.filter((player) => round.communicatorId === player.id || round.drawerIds.includes(player.id));
  const mine = rows.filter((row) => row.round === round.number);

  async function record(playerId: string, behavior: string) {
    setPending(`${playerId}:${behavior}`);
    setMessage(null);
    const note = (notes[playerId] ?? '').trim();
    const result = await dessinApi.observe(gameId, { playerId, behavior, tone, note: note || undefined });
    setPending(null);
    if (!result.ok) { setMessage(result.error); return; }
    setRows((current) => [...current, result.data]);
    setNotes((current) => ({ ...current, [playerId]: '' }));
  }

  async function remove(id: string) {
    const result = await dessinApi.unobserve(gameId, id);
    if (result.ok) setRows((current) => current.filter((row) => row.id !== id));
    else { setMessage(result.error); void reload(); }
  }

  return (
    <section aria-labelledby="observation" className="rounded-xl border border-white/15 bg-white/[0.06] p-4">
      <h2 id="observation" className="font-display text-lg font-semibold text-white">Observation en direct</h2>
      <p className="mt-1 text-sm text-white/65">Relevez un comportement en un clic. Aide au débriefing : aucun score, jamais visible des joueurs ni de l’organisme.</p>
      <div role="group" aria-label="Tonalité du prochain relevé" className="mt-3 grid grid-cols-2 gap-2">
        {(['strength', 'watch'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={tone === value}
            onClick={() => setTone(value)}
            className={cn(
              'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300',
              tone === value ? (value === 'strength' ? 'border-orange-400 bg-orange-500 text-petrol-950' : 'border-warning bg-warning-soft text-ink') : 'border-white/20 bg-white/10 text-white hover:bg-white/20',
            )}
          >
            {value === 'strength' ? <Plus className="size-4" aria-hidden /> : <TriangleAlert className="size-4" aria-hidden />}
            {TONES[value]}
          </button>
        ))}
      </div>
      {message ? <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">{message}</p> : null}

      <ul className="mt-4 space-y-4">
        {participants.map((player) => {
          const role = roleOf(player.id);
          return (
            <li key={player.id} className="rounded-lg border border-white/15 bg-petrol-900/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-semibold">{player.nickname}</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold text-white/80">{role === 'communicant' ? 'Communicant' : 'Dessinateur'}</span>
                {role === 'drawer' ? (round.colors[player.id] ?? []).map((color) => <ColorTag key={color} color={color} className="px-2 py-0.5 text-xs" />) : null}
              </div>
              <div className="mt-2"><KpiLine kpis={game.kpis?.[player.id]} /></div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {BEHAVIORS[role].map((behavior) => (
                  <button
                    key={behavior.code}
                    type="button"
                    disabled={pending !== null}
                    onClick={() => void record(player.id, behavior.code)}
                    className="min-h-9 rounded-md border border-white/25 bg-white/10 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300 disabled:opacity-50"
                  >
                    {behavior.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={notes[player.id] ?? ''}
                maxLength={NOTE_MAX}
                onChange={(event) => setNotes((current) => ({ ...current, [player.id]: event.target.value }))}
                aria-label={`Note libre pour ${player.nickname} (jointe au prochain relevé)`}
                placeholder="Note libre (jointe au prochain relevé)"
                className="mt-2 w-full rounded-md border border-white/25 bg-white/10 px-3 py-2 text-sm text-white placeholder:text-white/45 focus-visible:outline-2 focus-visible:outline-orange-300"
              />
            </li>
          );
        })}
      </ul>

      <div className="mt-4">
        <h3 className="text-sm font-semibold text-white/80">Relevés de cette manche ({mine.length})</h3>
        {mine.length === 0 ? <p className="mt-1 text-sm text-white/55">Aucun relevé pour l’instant.</p> : (
          <ul className="mt-2 space-y-1.5">
            {[...mine].reverse().map((row) => (
              <li key={row.id} className="flex items-start gap-2 rounded-md bg-white/10 px-2.5 py-1.5 text-sm">
                <span aria-hidden className={cn('mt-0.5 size-2.5 shrink-0 rounded-full', row.tone === 'strength' ? 'bg-orange-400' : 'bg-warning')} />
                <span className="min-w-0 flex-1">
                  <strong>{nick(row.playerId)}</strong> · {behaviorLabel(row.behavior)} <span className="text-white/60">({TONES[row.tone].toLowerCase()})</span>
                  {row.note ? <span className="block text-white/70">{row.note}</span> : null}
                </span>
                <button type="button" onClick={() => void remove(row.id)} aria-label={`Retirer le relevé : ${nick(row.playerId)}, ${behaviorLabel(row.behavior)}`} className="shrink-0 rounded p-1 text-white/60 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-orange-300">
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Button type="button" variant="inverse" size="sm" className="mt-3" onClick={() => void reload()}>Actualiser la liste</Button>
    </section>
  );
}
