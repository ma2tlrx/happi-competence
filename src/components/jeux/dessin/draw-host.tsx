'use client';

import { ArrowRight, Flag, Play, Square, Wand2, X } from 'lucide-react';
import Link from '@/components/ui/link';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';

import { CodeBadge } from '@/components/jeux/shared/code-badge';
import { JoinQr } from '@/components/jeux/shared/join-qr';
import { GameHeading, GamePanel, GameStage } from '@/components/jeux/shared/game-shell';
import { LiveRegion } from '@/components/jeux/shared/live-region';
import { PlayerChip } from '@/components/jeux/shared/player-chip';
import { usePolledResource } from '@/components/jeux/shared/use-polled-resource';
import { Button } from '@/components/ui/button';
import { dessinApi, type DrawView } from '@/lib/jeux/dessin/client';
import { QUESTION_MODES } from '@/lib/jeux/dessin/engine';
import { DIFFICULTIES } from '@/lib/jeux/dessin/images';
import { cn } from '@/lib/utils';

import { ObservationPanel } from './observation-panel';
import { ReferenceImage, StaleBanner } from './plan';
import { RevealView } from './reveal';
import { formatClock, useRemainingSeconds, useServerClock } from './use-clock';

const noSubscription = () => () => {};

/**
 * Écran de l'animateur (ordinateur, projecteur) : salon avec code et QR, choix du communicant, suivi de la manche avec les
 * indicateurs en direct, observation des comportements, révélation et passage à la manche suivante.
 * L'animateur ne joue pas. Droits : compte animateur propriétaire de la partie (contrôlé par le serveur).
 */
export function DrawHost({ gameId }: { gameId: string }) {
  const clock = useServerClock();
  const { data: game, error, setData, refresh } = usePolledResource<DrawView>(
    () => dessinApi.get(gameId).then((result) => {
      if (!result.ok) return result;
      clock.sync(result.data.serverNow);
      return { ok: true as const, data: result.data.game };
    }),
    2000,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [communicatorId, setCommunicatorId] = useState<string>('');
  const origin = useSyncExternalStore(noSubscription, () => window.location.origin, () => '');

  const run = useCallback(async (key: string, action: () => ReturnType<typeof dessinApi.get>) => {
    setBusy(key);
    setMessage(null);
    const result = await action();
    setBusy(null);
    if (result.ok) {
      clock.sync(result.data.serverNow);
      setData(result.data.game);
    } else setMessage(result.error);
  }, [clock, setData]);

  const round = game?.round;
  const remaining = useRemainingSeconds(game?.status === 'drawing' ? round?.endsAt : null, clock.now);
  const nicknames = useMemo(() => Object.fromEntries((game?.players ?? []).map((player) => [player.id, player.nickname])), [game?.players]);

  if (error && !game) {
    return (
      <GameStage className="my-auto py-10 text-center">
        <p role="alert" className="text-lg text-white/85">{error.status === 404 ? 'Cette partie est introuvable : elle a peut-être expiré.' : error.message}</p>
        <Button asChild variant="inverse" className="mt-5"><Link href="/jeux/dessin">Créer une nouvelle partie</Link></Button>
      </GameStage>
    );
  }
  if (!game) return <GameStage className="my-auto py-10 text-center"><p role="status" className="text-lg text-white/80">Chargement de la partie…</p></GameStage>;

  const mode = QUESTION_MODES[game.config.questionMode];
  const selected = communicatorId && game.players.some((player) => player.id === communicatorId) ? communicatorId : (game.players[0]?.id ?? '');
  const joinUrl = origin ? `${origin}/jouer?code=${game.code}` : '';
  const done = round ? round.drawerIds.filter((id) => game.players.find((player) => player.id === id)?.hasSubmitted).length : 0;

  return (
    <GameStage size="stage" className="py-2">
      <LiveRegion message={`Manche ${round?.number ?? 0}. Statut : ${game.status}.`} />
      {error && game ? <StaleBanner onRetry={refresh} /> : null}
      {message ? <p role="alert" className="mx-auto mb-4 max-w-3xl rounded-lg bg-danger-soft px-4 py-2 text-center font-semibold text-danger">{message}</p> : null}

      <div className="mb-4 flex flex-wrap items-center justify-center gap-2 text-sm">
        <Badge>{DIFFICULTIES[game.config.difficulty].label}</Badge>
        <Badge>{Math.round(game.config.durationSec / 60)} min par manche</Badge>
        <Badge>{game.config.rounds} manche{game.config.rounds > 1 ? 's' : ''}</Badge>
        <Badge accent>{mode.label}</Badge>
      </div>

      {game.status === 'lobby' ? (
        <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-2">
          <GamePanel className="flex flex-col items-center gap-5 text-center">
            <GameHeading eyebrow="Communication par dessin" title="Rejoignez la partie" as="h1" />
            <CodeBadge code={game.code} size="xl" />
            {joinUrl ? <JoinQr url={joinUrl} size={220} /> : null}
            <p className="text-white/75">Sur ordinateur : ouvrez <strong className="text-white">/jouer</strong> et saisissez le code, ou scannez le QR code.</p>
          </GamePanel>
          <GamePanel className="space-y-4">
            <h2 className="font-display text-xl font-semibold text-white">Joueurs ({game.players.length} sur {game.config.maxPlayers})</h2>
            {game.players.length === 0 ? <p className="text-white/70">Personne n’est encore arrivé.</p> : (
              <ul className="space-y-2">{game.players.map((player) => <li key={player.id}><PlayerChip nickname={player.nickname} /></li>)}</ul>
            )}
            <div>
              <label htmlFor="communicant" className="text-sm font-semibold text-white/80">Premier communicant</label>
              <select
                id="communicant"
                value={selected}
                onChange={(event) => setCommunicatorId(event.target.value)}
                disabled={game.players.length === 0}
                className="mt-1 min-h-11 w-full rounded-lg border border-white/25 bg-white px-3 text-ink focus-visible:outline-2 focus-visible:outline-orange-300"
              >
                {game.players.map((player) => <option key={player.id} value={player.id}>{player.nickname}</option>)}
              </select>
              <p className="mt-1 text-sm text-white/60">Le rôle passe ensuite au joueur suivant à chaque manche.</p>
            </div>
            <div className="rounded-lg bg-white/10 p-3 text-sm text-white/80"><strong className="text-white">{mode.label}.</strong> {mode.summary}</div>
            <div className="flex flex-wrap gap-3">
              <Button size="lg" onClick={() => run('start', () => dessinApi.start(gameId, selected))} disabled={game.players.length < 2 || !selected} loading={busy === 'start'}>
                <Play aria-hidden />
                Lancer la partie
              </Button>
              <Button variant="inverse" onClick={() => run('end', () => dessinApi.end(gameId))} loading={busy === 'end'}><X aria-hidden />Annuler la partie</Button>
            </div>
            {game.players.length < 2 ? <p className="text-sm text-white/60">Il faut au moins 2 joueurs (1 communicant et 1 dessinateur).</p> : null}
          </GamePanel>
        </div>
      ) : null}

      {game.status !== 'lobby' && game.status !== 'game_over' && round ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(22rem,1fr)]">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-2xl font-semibold text-white">Manche {round.number} sur {round.total}</h1>
              <span className="rounded-full bg-orange-500 px-3 py-1 text-sm font-semibold text-petrol-950">Communicant : {nicknames[round.communicatorId] ?? '—'}</span>
            </div>

            {game.status === 'assigning' ? (
              <GamePanel className="space-y-3">
                <h2 className="font-display text-xl font-semibold text-white">Le communicant répartit les couleurs</h2>
                <p className="text-white/80">Le dessin démarrera à sa validation. Si besoin (joueur absent), vous pouvez répartir automatiquement.</p>
                {round.imageId ? <div className="max-w-xl"><ReferenceImage imageId={round.imageId} className="shadow-lg ring-2 ring-white/20" /></div> : null}
                <Button variant="inverse" onClick={() => run('auto', () => dessinApi.autoAssign(gameId))} loading={busy === 'auto'}><Wand2 aria-hidden />Répartir automatiquement et lancer</Button>
              </GamePanel>
            ) : null}

            {game.status === 'drawing' ? (
              <GamePanel className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className={cn('inline-flex items-center rounded-xl px-5 py-2 font-mono text-5xl font-semibold tabular-nums', remaining !== null && remaining <= 30 ? 'bg-danger text-white' : 'bg-white text-petrol-900')} role="timer" aria-label="Temps restant">
                    {remaining === null ? '–:––' : formatClock(remaining)}
                  </div>
                  <p className="text-lg text-white/80">{done} dessinateur{done > 1 ? 's' : ''} sur {round.drawerIds.length} {done > 1 ? 'ont' : 'a'} terminé</p>
                </div>
                {round.imageId ? <div className="max-w-xl"><ReferenceImage imageId={round.imageId} className="shadow-lg ring-2 ring-white/20" /></div> : null}
                <Button size="lg" onClick={() => run('finish', () => dessinApi.finish(gameId))} loading={busy === 'finish'}><Flag aria-hidden />Terminer le dessin et révéler</Button>
              </GamePanel>
            ) : null}

            {game.status === 'reveal' && round.imageId && round.strokes ? (
              <>
                <RevealView imageId={round.imageId} strokes={round.strokes} colors={round.colors} nicknames={nicknames} size="xl" />
                <div className="flex flex-wrap items-center gap-3">
                  <Button size="lg" onClick={() => run('next', () => dessinApi.next(gameId))} loading={busy === 'next'}>
                    {round.number >= round.total ? <><Flag aria-hidden />Terminer la partie</> : <>Manche suivante<ArrowRight aria-hidden /></>}
                  </Button>
                  {round.number < round.total ? <Button variant="inverse" onClick={() => run('end', () => dessinApi.end(gameId))} loading={busy === 'end'}><Square aria-hidden />Arrêter ici</Button> : null}
                </div>
              </>
            ) : null}
          </div>
          <ObservationPanel gameId={gameId} game={game} />
        </div>
      ) : null}

      {game.status === 'game_over' ? (
        <GameStage className="my-10">
          <GameHeading eyebrow="Communication par dessin" title="Partie terminée" />
          <GamePanel className="mt-6 space-y-3 text-center">
            <p className="text-white/85">{game.history.length} manche{game.history.length > 1 ? 's' : ''} jouée{game.history.length > 1 ? 's' : ''}. Place au débriefing.</p>
            <p className="text-sm text-white/65">Indicateurs et relevés sont conservés pour l’animateur et les formateurs des participants (24 mois), hors bilan.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button asChild><Link href="/jeux/dessin">Nouvelle partie</Link></Button>
              <Button asChild variant="inverse"><Link href="/jeux">Retour aux jeux</Link></Button>
            </div>
          </GamePanel>
        </GameStage>
      ) : null}
    </GameStage>
  );
}

function Badge({ children, accent = false }: { children: React.ReactNode; accent?: boolean }) {
  return <span className={cn('rounded-full px-3 py-1 font-medium', accent ? 'bg-orange-500/20 text-orange-100' : 'bg-white/10 text-white/80')}>{children}</span>;
}
