import { Card, CardBody, CardHeader, Notice } from '@/components/ui/primitives';
import { CRITERIA, formatKpi, LEVELS } from '@/lib/jeux/leadership/labels';
import type { LeadershipObservation, LeadershipRound } from '@/lib/jeux/leadership/results-load';

const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Fiche participant (formateurs, administrateur) : manches de HAPPI Leadership où la personne était Chef, et relevés
 * de l'animateur. Indicateurs provisoires, hors bilan : une aide à l'observation et au débriefing, jamais une note.
 */
export function LeadershipSection({ rounds, observations, participantName }: { rounds: LeadershipRound[]; observations: LeadershipObservation[]; participantName: string }) {
  if (rounds.length === 0 && observations.length === 0) return null;
  return (
    <Card className="mt-6">
      <CardHeader
        title="HAPPI Leadership (hors bilan)"
        description={`Manches où ${participantName} était Chef, et relevés de l’animateur.`}
      />
      <CardBody className="space-y-5">
        <Notice>
          Indicateurs provisoires (non calibrés), calculés par le jeu à partir des actions enregistrées. Ils aident à
          préparer le débriefing ; ils ne comptent pas dans le bilan et ne remplacent pas votre évaluation.
        </Notice>
        {rounds.slice(0, 10).map((round) => (
          <section key={round.id} className="space-y-2">
            <h3 className="font-semibold text-ink">
              Manche {round.roundIndex + 1} · {date(round.receivedAt)}
              <span className="ml-2 text-sm font-normal text-ink-subtle">
                {round.kpiVersion}
                {round.quality === 'degraded' ? ' · données partielles' : ''}
              </span>
            </h3>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {round.kpis.map((k) => (
                <div key={k.code} className="flex justify-between gap-3 border-b border-line py-1">
                  <dt className="text-ink-muted">
                    {k.code} · {k.label}
                  </dt>
                  <dd className="text-right text-ink">{formatKpi(k)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        {observations.length > 0 ? (
          <section className="space-y-2">
            <h3 className="font-semibold text-ink">Relevés de l’animateur</h3>
            <ul className="space-y-1 text-sm">
              {observations.slice(0, 40).map((o) => (
                <li key={o.id}>
                  <span className="text-ink">{CRITERIA[o.criterion] ?? o.criterion}</span> : {LEVELS[o.level] ?? o.level}
                  <span className="text-ink-subtle"> · manche {o.roundIndex + 1}, {date(o.observedAt)}</span>
                  {o.comment ? <span className="block text-ink-muted">« {o.comment} »</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </CardBody>
    </Card>
  );
}
