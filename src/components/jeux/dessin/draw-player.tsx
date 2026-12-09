'use client';

import { Check, Hourglass, MessageSquareQuote, Palette, Timer } from 'lucide-react';
import Link from '@/components/ui/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { CodeBadge } from '@/components/jeux/shared/code-badge';
import { GameHeading, GamePanel, GameStage } from '@/components/jeux/shared/game-shell';
import { LiveRegion } from '@/components/jeux/shared/live-region';
import { PlayerChip } from '@/components/jeux/shared/player-chip';
import { usePolledResource } from '@/components/jeux/shared/use-polled-resource';
import { Button } from '@/components/ui/button';
import { loginUrl } from '@/lib/jeux/client-http';
import { dessinApi, sendStrokesOnLeave, type DrawView } from '@/lib/jeux/dessin/client';
import { QUESTION_MODES } from '@/lib/jeux/dessin/engine';
import { DIFFICULTIES } from '@/lib/jeux/dessin/images';
import { cn } from '@/lib/utils';

import { AssignColors } from './assign-colors';
import { DrawingCanvas, type CanvasHandle } from './drawing-canvas';
import { ColorTag, ReferenceImage, StaleBanner } from './plan';
import { RevealView } from './reveal';
import { formatClock, useRemainingSeconds, useServerClock } from './use-clock';

/**
 * Écran d'un joueur (ordinateur en priorité, tablette et téléphone possibles) : salon, puis, à chaque manche, soit le
 * communicant (image, répartition des couleurs, consignes), soit un dessinateur (feuille, couleur imposée, chronomètre).
 * L'identité vient de la session : aucun jeton. Le serveur ne livre l'image qu'au communicant.
 */
export function DrawPlayer({ gameId, trial }: { gameId: string; trial: boolean }) {
  const clock = useServerClock();
  const { data: game, error, setData, refresh } = usePolledResource<DrawView>(
    () => dessinApi.getAsPlayer(gameId).then((result) => {
      if (!result.ok) return result;
      clock.sync(result.data.serverNow);
      return { ok: true as const, data: result.data.game };
    }),
    2000,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const apply = useCallback((response: { game: DrawView; serverNow: number }) => {
    clock.sync(response.serverNow);
    setData(response.game);
  }, [clock, setData]);

  if (error && !game) {
    return (
      <GameStage className="my-auto py-10 text-center">
        <p role="alert" className="text-lg text-white/85">{error.status === 404 ? 'Cette partie est introuvable : elle a peut-être expiré.' : error.message}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {error.status === 401 ? <Button asChild><Link href={loginUrl(`/jouer/dessin/${gameId}`)}>Se reconnecter</Link></Button> : null}
          <Button asChild variant="inverse"><Link href="/jouer">Rejoindre une autre partie</Link></Button>
        </div>
      </GameStage>
    );
  }
  if (!game) {
    return <GameStage className="my-auto py-10 text-center"><p role="status" className="text-lg text-white/80">Chargement de la partie…</p></GameStage>;
  }

  const round = game.round;
  const nicknames = Object.fromEntries(game.players.map((player) => [player.id, player.nickname]));
  const mode = QUESTION_MODES[game.config.questionMode];
  const isCommunicant = game.me.role === 'communicant';
  const trialNotice = trial ? <p className="mb-4 rounded-lg border border-orange-300/50 bg-orange-500/15 px-3 py-2 text-center text-sm font-medium text-orange-100">Partie d’essai : aucun résultat n’est enregistré.</p> : null;
  const announce = game.status === 'lobby' ? 'En attente de l’animateur.' : round ? `Manche ${round.number} sur ${round.total}. ${isCommunicant ? 'Vous êtes le communicant.' : 'Vous êtes dessinateur.'}` : '';

  return (
    <GameStage size="stage" className="py-2">
      {error && game ? <StaleBanner onRetry={refresh} /> : null}
      <LiveRegion message={announce} />
      {trialNotice}

      {game.status === 'lobby' ? (
        <GameStage className="my-8">
          <GameHeading eyebrow="Communication par dessin" title="En attente de l’animateur" />
          <GamePanel className="mt-6 space-y-4 text-center">
            <CodeBadge code={game.code} />
            <p className="text-white/80">{game.players.length} joueur{game.players.length > 1 ? 's' : ''} dans la salle (maximum {game.config.maxPlayers}).</p>
            <ul className="space-y-2 text-left">{game.players.map((player) => <li key={player.id}><PlayerChip nickname={player.nickname} /></li>)}</ul>
            <p className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white/80"><Hourglass className="mr-1 inline size-4" aria-hidden />L’animateur lancera la partie. Vous saurez alors si vous êtes communicant ou dessinateur.</p>
          </GamePanel>
        </GameStage>
      ) : null}

      {game.status === 'assigning' && round ? (
        isCommunicant && round.imageId ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <Header number={round.number} total={round.total} role="Communicant" />
              <ReferenceImage imageId={round.imageId} className="shadow-lg ring-2 ring-white/20" />
              <RulesCard title="Règle de la partie" text={mode.communicant} summary={mode.label} />
            </div>
            <div>
              {message ? <p role="alert" className="mb-3 rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">{message}</p> : null}
              <AssignColors
                imageId={round.imageId}
                drawers={round.drawerIds.map((id) => ({ id, nickname: nicknames[id] ?? 'Dessinateur' }))}
                busy={busy}
                onValidate={async (assignment, reassignments) => {
                  setBusy(true);
                  setMessage(null);
                  const result = await dessinApi.assign(gameId, assignment, reassignments);
                  setBusy(false);
                  if (result.ok) apply(result.data); else setMessage(result.error);
                }}
              />
            </div>
          </div>
        ) : (
          <GameStage className="my-8">
            <Header number={round.number} total={round.total} role="Dessinateur" />
            <GamePanel className="space-y-3 text-center">
              <Palette className="mx-auto size-10 text-orange-300" aria-hidden />
              <h2 className="font-display text-2xl font-semibold text-white">Le communicant répartit les couleurs</h2>
              <p className="text-white/80">Vous recevrez votre couleur dans un instant. Le temps ne démarre pas encore.</p>
            </GamePanel>
            <RulesCard title="Règle de la partie" text={mode.drawers} summary={mode.label} />
          </GameStage>
        )
      ) : null}

      {game.status === 'drawing' && round ? (
        isCommunicant && round.imageId ? (
          <CommunicantScreen game={game} imageId={round.imageId} nicknames={nicknames} clock={clock} />
        ) : (
          <DrawerScreen key={round.number} gameId={gameId} game={game} clock={clock} />
        )
      ) : null}

      {game.status === 'reveal' && round?.imageId && round.strokes ? (
        <div className="space-y-5">
          <GameHeading eyebrow={`Manche ${round.number} sur ${round.total}`} title="Révélation" />
          <RevealView imageId={round.imageId} strokes={round.strokes} colors={round.colors} nicknames={nicknames} />
          <p className="text-center text-sm text-white/70">L’animateur lance la manche suivante. Le rôle de communicant passe au joueur suivant.</p>
        </div>
      ) : null}

      {game.status === 'game_over' ? (
        <GameStage className="my-10">
          <GameHeading eyebrow="Communication par dessin" title="Partie terminée" />
          <GamePanel className="mt-6 space-y-3 text-center">
            <p className="text-white/85">Merci d’avoir joué. Le débriefing se fait maintenant avec l’animateur : qu’est-ce qui a aidé à se comprendre ? Qu’est-ce qui a manqué ?</p>
            <p className="text-sm text-white/60">{game.history.length} manche{game.history.length > 1 ? 's' : ''} jouée{game.history.length > 1 ? 's' : ''}.</p>
            <Button asChild variant="inverse"><Link href="/jouer">Rejoindre une autre partie</Link></Button>
          </GamePanel>
        </GameStage>
      ) : null}
    </GameStage>
  );
}

function Header({ number, total, role }: { number: number; total: number; role: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-white/80">Manche {number} sur {total}</span>
      <span className="rounded-full bg-orange-500 px-3 py-1 text-sm font-semibold text-petrol-950">{role}</span>
    </div>
  );
}

function RulesCard({ title, text, summary }: { title: string; text: string; summary: string }) {
  return (
    <div className="mt-4 rounded-xl border border-white/15 bg-white/[0.06] p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-orange-300"><MessageSquareQuote className="size-4" aria-hidden />{title}</p>
      <p className="mt-1 font-display text-lg font-semibold text-white">{summary}</p>
      <p className="mt-1 text-white/80">{text}</p>
    </div>
  );
}

function Clock({ remaining }: { remaining: number | null }) {
  const low = remaining !== null && remaining <= 30;
  return (
    <div className={cn('inline-flex items-center gap-2 rounded-xl px-4 py-2 font-mono text-3xl font-semibold tabular-nums', low ? 'bg-danger text-white' : 'bg-white text-petrol-900')} role="timer" aria-label="Temps restant">
      <Timer className="size-6" aria-hidden />
      {remaining === null ? '–:––' : formatClock(remaining)}
    </div>
  );
}

function CommunicantScreen({ game, imageId, nicknames, clock }: { game: DrawView; imageId: string; nicknames: Record<string, string>; clock: ReturnType<typeof useServerClock> }) {
  const round = game.round!;
  const remaining = useRemainingSeconds(round.endsAt, clock.now);
  const mode = QUESTION_MODES[game.config.questionMode];
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div>
        <Header number={round.number} total={round.total} role="Communicant" />
        <ReferenceImage imageId={imageId} className="shadow-lg ring-2 ring-white/20" />
      </div>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3"><Clock remaining={remaining} /><span className="text-sm text-white/70">Niveau {DIFFICULTIES[game.config.difficulty].label.toLowerCase()}</span></div>
        <GamePanel>
          <h2 className="font-display text-lg font-semibold text-white">Décrivez l’image à voix haute</h2>
          <p className="mt-1 text-white/80">Les dessinateurs ne la voient pas. Soyez précis : formes, couleurs, tailles, positions les unes par rapport aux autres.</p>
        </GamePanel>
        <RulesCard title="Règle de la partie" text={mode.communicant} summary={mode.label} />
        <GamePanel>
          <h3 className="text-sm font-semibold text-white/80">Qui dessine quelle couleur</h3>
          <ul className="mt-2 space-y-2">
            {round.drawerIds.map((id) => (
              <li key={id} className="flex flex-wrap items-center gap-2"><span className="font-semibold">{nicknames[id] ?? 'Dessinateur'}</span>{(round.colors[id] ?? []).map((color) => <ColorTag key={color} color={color} />)}</li>
            ))}
          </ul>
        </GamePanel>
      </div>
    </div>
  );
}

function DrawerScreen({ gameId, game, clock }: { gameId: string; game: DrawView; clock: ReturnType<typeof useServerClock> }) {
  const round = game.round!;
  const colors = useMemo(() => game.me.colors ?? [], [game.me.colors]);
  const remaining = useRemainingSeconds(round.endsAt, clock.now);
  const mode = QUESTION_MODES[game.config.questionMode];
  const canvas = useRef<CanvasHandle>(null);
  const dirty = useRef(false);
  const sent = useRef(false);
  const [finished, setFinished] = useState(() => game.players.find((player) => player.id === game.me.playerId)?.hasSubmitted ?? false);
  const [note, setNote] = useState<string | null>(null);
  const over = remaining === 0;

  const save = useCallback(async (final: boolean) => {
    const snapshot = canvas.current?.snapshot();
    if (!snapshot) return;
    const result = await dessinApi.strokes(gameId, snapshot.strokes, snapshot.stats, final);
    if (!result.ok && final) setNote(result.error);
    if (result.ok && !final) dirty.current = false;
  }, [gameId]);

  // Sauvegarde régulière : rien n'est perdu si l'écran se ferme ou si la connexion saute.
  useEffect(() => {
    if (finished) return;
    // Sauvegarde de secours : les traits ne sont montrés qu'à la révélation (envoi final), inutile de réécrire plus souvent.
    const timer = window.setInterval(() => { if (dirty.current) void save(false); }, 12000);
    const leave = () => {
      const snapshot = canvas.current?.snapshot();
      if (snapshot && dirty.current) sendStrokesOnLeave(gameId, snapshot.strokes, snapshot.stats);
    };
    window.addEventListener('pagehide', leave);
    return () => { window.clearInterval(timer); window.removeEventListener('pagehide', leave); };
  }, [finished, gameId, save]);

  // Fin du temps : envoi final automatique (une seule fois).
  useEffect(() => {
    if (!over || finished || sent.current) return;
    sent.current = true;
    void save(true).then(() => setFinished(true));
  }, [over, finished, save]);

  async function finish() {
    if (sent.current) return;
    sent.current = true;
    await save(true);
    setFinished(true);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Header number={round.number} total={round.total} role="Dessinateur" />
        <Clock remaining={remaining} />
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3">
        <MessageSquareQuote className="size-5 shrink-0 text-orange-300" aria-hidden />
        <p className="text-white/85"><strong className="text-white">{mode.label}.</strong> {mode.drawers}</p>
      </div>
      <DrawingCanvas colors={colors} disabled={finished || over} getNow={clock.now} startedAt={round.startedAt} onChange={() => { dirty.current = true; }} handle={canvas} />
      {note ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">{note}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        {finished ? (
          <p role="status" className="flex items-center gap-2 rounded-lg bg-white/10 px-4 py-3 font-semibold text-white"><Check className="size-5 text-orange-300" aria-hidden />Dessin envoyé. En attente des autres dessinateurs…</p>
        ) : (
          <Button type="button" size="lg" onClick={finish} disabled={over}>
            <Check aria-hidden />
            J’ai terminé mon dessin
          </Button>
        )}
      </div>
    </div>
  );
}
