'use client';

import { Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Notice } from '@/components/ui/primitives';
import { dessinApi, type CreateInput } from '@/lib/jeux/dessin/client';
import { QUESTION_MODES, type QuestionMode } from '@/lib/jeux/dessin/engine';
import { DIFFICULTIES, IMAGES, colorsOf, type Difficulty } from '@/lib/jeux/dessin/images';
import { cn } from '@/lib/utils';

const DURATIONS = [180, 300, 480, 600, 900];

function Choice({ checked, onSelect, title, children }: { checked: boolean; onSelect: () => void; title: string; children?: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        'flex min-h-14 flex-col items-start rounded-lg border-2 px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500',
        checked ? 'border-orange-500 bg-orange-50' : 'border-line bg-white hover:border-petrol-300',
      )}
    >
      <span className="font-semibold text-ink">{title}</span>
      {children ? <span className="text-sm text-ink-muted">{children}</span> : null}
    </button>
  );
}

/** Configuration d'une partie de « Communication par dessin » (animateur). Le serveur revalide tout. */
export function DrawCreate() {
  const router = useRouter();
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [difficulty, setDifficulty] = useState<Difficulty>('moyen');
  const [durationSec, setDurationSec] = useState(300);
  const [questionMode, setQuestionMode] = useState<QuestionMode>('libre');
  const [rounds, setRounds] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const input: CreateInput = { maxPlayers, difficulty, durationSec, questionMode, rounds };
    const result = await dessinApi.create(input);
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      return;
    }
    router.push(`/jeux/dessin/partie/${result.data.gameId}`);
  }

  const available = IMAGES.filter((image) => image.difficulty === difficulty && colorsOf(image).length >= maxPlayers - 1).length;

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card>
        <CardHeader title="Joueurs" description="Un communicant et 1 à 3 dessinateurs. L’animateur ne joue pas." />
        <CardBody>
          <div role="radiogroup" aria-label="Nombre de joueurs" className="grid gap-3 sm:grid-cols-3">
            <Choice checked={maxPlayers === 2} onSelect={() => setMaxPlayers(2)} title="2 joueurs">1 communicant, 1 dessinateur</Choice>
            <Choice checked={maxPlayers === 3} onSelect={() => setMaxPlayers(3)} title="3 joueurs">1 communicant, 2 dessinateurs</Choice>
            <Choice checked={maxPlayers === 4} onSelect={() => setMaxPlayers(4)} title="4 joueurs">1 communicant, 3 dessinateurs</Choice>
          </div>
          <p className="mt-3 text-sm text-ink-muted">Le rôle de communicant tourne à chaque manche ; vous choisissez le premier au lancement. Le communicant répartit les couleurs entre les dessinateurs.</p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Niveau de difficulté" description="Selon le nombre d’éléments, les formes, les proportions, les positions relatives, les chevauchements et les détails." />
        <CardBody>
          <div role="radiogroup" aria-label="Niveau de difficulté" className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(DIFFICULTIES) as Difficulty[]).map((level) => (
              <Choice key={level} checked={difficulty === level} onSelect={() => setDifficulty(level)} title={DIFFICULTIES[level].label}>{DIFFICULTIES[level].hint}</Choice>
            ))}
          </div>
          <p className="mt-3 text-sm text-ink-muted">{available} image{available > 1 ? 's' : ''} disponible{available > 1 ? 's' : ''} pour cette configuration, tirées au hasard sans répétition.</p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Mode de communication" description="À l’oral, en salle : qui a le droit de poser des questions ?" />
        <CardBody>
          <div role="radiogroup" aria-label="Mode de communication" className="grid gap-3 lg:grid-cols-3">
            {(Object.keys(QUESTION_MODES) as QuestionMode[]).map((mode) => (
              <Choice key={mode} checked={questionMode === mode} onSelect={() => setQuestionMode(mode)} title={QUESTION_MODES[mode].label}>{QUESTION_MODES[mode].summary}</Choice>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Durée et manches" />
        <CardBody className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="duree" className="text-sm font-semibold text-ink">Durée d’une manche</label>
            <select id="duree" value={durationSec} onChange={(event) => setDurationSec(Number(event.target.value))} className="mt-1 min-h-11 w-full rounded-md border border-line-strong bg-white px-3 text-ink">
              {DURATIONS.map((value) => <option key={value} value={value}>{value / 60} minutes</option>)}
            </select>
            <p className="mt-1 text-sm text-ink-muted">Le temps démarre quand le communicant a réparti les couleurs.</p>
          </div>
          <div>
            <label htmlFor="manches" className="text-sm font-semibold text-ink">Nombre de manches</label>
            <select id="manches" value={rounds} onChange={(event) => setRounds(Number(event.target.value))} className="mt-1 min-h-11 w-full rounded-md border border-line-strong bg-white px-3 text-ink">
              {[1, 2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value} manche{value > 1 ? 's' : ''}</option>)}
            </select>
            <p className="mt-1 text-sm text-ink-muted">Une nouvelle image et un nouveau communicant à chaque manche.</p>
          </div>
        </CardBody>
      </Card>

      {error ? <Notice variant="danger" title="La partie n’a pas pu être créée">{error}</Notice> : null}
      <Notice title="Un support d’observation, pas une évaluation">
        Le jeu ne mesure pas une compétence à partir de la ressemblance des dessins. Pendant la partie, vous relevez les comportements (écoute, précision des consignes, reformulation…) et
        le jeu enregistre des indicateurs d’activité (traits, retours en arrière, temps) pour le débriefing. Ces éléments ne sont visibles que de vous et des formateurs du participant, hors bilan.
      </Notice>
      <Button type="submit" size="lg" loading={busy}>
        <Play aria-hidden />
        Créer la partie
      </Button>
    </form>
  );
}
