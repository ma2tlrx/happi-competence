import { ArrowLeft, BellRing, CalendarDays, Pencil } from 'lucide-react';
import type { Metadata } from 'next';
import Link from '@/components/ui/link';
import { notFound } from 'next/navigation';

import { SessionStatusBadge } from '@/components/passport/session-status';
import { SatisfactionResults } from '@/components/satisfaction/results-view';
import { ReferralStatusBadge } from '@/components/referrals/display';
import { CapacityForm, WaitlistAssignButton } from '@/components/referrals/staff-actions';
import { groupStatusBadge } from '@/components/trainer/labels';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/overlays';
import { Avatar, Badge, Card, CardBody, CardHeader, EmptyState, Notice, PageHeader, Table, TableWrap, Td, Th, Tr } from '@/components/ui/primitives';
import { hasPermission, requireRole } from '@/lib/auth/session';
import { DROPOUT_REASON_LABELS, dropoutAlerts } from '@/lib/outcomes/dropout';
import { freeSeats, rankCandidates } from '@/lib/referrals/compatibility';
import { DAYS, labelsOf, SLOTS } from '@/lib/referrals/fields';
import { OPEN_STATUSES } from '@/lib/referrals/status';
import { dropReasonLabel } from '@/lib/outcomes/labels';
import { loadSatisfactionResults } from '@/lib/satisfaction/load';
import { satisfactionWindow } from '@/lib/satisfaction/window';
import { createClient } from '@/lib/supabase/server';
import { cn, formatDate, formatTimeRange, isUuid } from '@/lib/utils';

import { updateGroup } from '../../actions';
import { GroupForm } from '../group-form';
import { AddMemberDialog, DropoutDialog, MemberActions, OrganizationSelect, PlanSessionsForm } from './group-client';

export const metadata: Metadata = { title: 'Groupe' };

export default async function GroupPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cree?: string; planifie?: string }> }) {
  const { id } = await params;
  const { cree, planifie } = await searchParams;
  if (!isUuid(id)) notFound();
  const user = await requireRole('formateur', 'admin');
  const supabase = await createClient();
  const { data: group } = await supabase
    .from('groups')
    .select('id, name, status, start_date, end_date, program_id, organization_id, capacity, is_demo, programs ( id, name, min_group_size, max_group_size ), organizations ( id, name )')
    .eq('id', id)
    .maybeSingle();
  if (!group) notFound();

  const canReferrals = hasPermission(user, 'referrals.manage');
  const [members, sessions, outline, trainers, programs, organizations, staff, candidates, satisfaction, waiting] = await Promise.all([
    supabase
      .from('group_members')
      .select('status, joined_at, drop_reason, drop_details, dropped_at, participants ( id, first_name, last_name, email, user_id, organization_id )')
      .eq('group_id', id)
      .order('joined_at'),
    supabase.from('sessions').select('id, number, scheduled_date, start_time, end_time, status, program_session_id').eq('group_id', id).order('number'),
    supabase.from('program_sessions').select('id, number, title').eq('program_id', group.program_id).order('number'),
    supabase.from('group_trainers').select('trainer_id, is_lead').eq('group_id', id),
    supabase.from('programs').select('id, name').eq('status', 'active'),
    supabase.from('organizations').select('id, name').eq('status', 'active').order('name'),
    supabase.from('staff_directory').select('id, first_name, last_name'),
    supabase.from('participants').select('id, first_name, last_name, email').eq('status', 'active').order('last_name').limit(200),
    loadSatisfactionResults(supabase, [id]),
    canReferrals
      ? supabase
          .from('referrals')
          .select('id, first_name, last_name, status, program_id, availability_days, availability_slots, desired_start_date, created_at, organizations ( name )')
          .in('status', [...OPEN_STATUSES])
          .eq('is_demo', group.is_demo)
          .or(`program_id.is.null,program_id.eq.${group.program_id}`)
          .order('created_at')
          .limit(100)
      : Promise.resolve({ data: [] }),
  ]);
  const sessionIds = (sessions.data ?? []).map((session) => session.id);
  const { data: attendance } = sessionIds.length
    ? await supabase.from('attendance').select('participant_id, session_id, status').in('session_id', sessionIds)
    : { data: [] as { participant_id: string; session_id: string; status: string }[] };

  const activeMembers = (members.data ?? []).filter((member) => member.status === 'active' && member.participants);
  // Abandon : départ en cours de parcours (conservé dans les statistiques) ; retrait : erreur d'inscription.
  const droppedMembers = (members.data ?? []).filter((member) => member.status === 'dropped' && member.participants);
  const removedMembers = (members.data ?? []).filter((member) => member.status === 'removed' && member.participants);
  const memberIds = new Set((members.data ?? []).map((member) => member.participants?.id));
  const max = group.programs?.max_group_size ?? 8;
  const min = group.programs?.min_group_size ?? 4;
  const seats = freeSeats(group.capacity, max, activeMembers.length);
  const capacity = Math.min(group.capacity ?? max, max);
  const today = new Date().toISOString().slice(0, 10);
  const proposals = rankCandidates(
    (waiting.data ?? []).map((row) => ({
      ...row,
      programId: row.program_id,
      availabilityDays: row.availability_days,
      availabilitySlots: row.availability_slots,
      desiredStartDate: row.desired_start_date,
      createdAt: row.created_at,
    })),
    {
      programId: group.program_id,
      startDate: group.start_date,
      endDate: group.end_date,
      sessions: (sessions.data ?? []).map((session) => ({ date: session.scheduled_date, startTime: session.start_time, status: session.status })),
    },
    today,
  ).slice(0, 10);
  const planned = new Set((sessions.data ?? []).map((session) => session.program_session_id));
  const missing = (outline.data ?? []).filter((item) => !planned.has(item.id));
  // Formulaire de planification affiché : la carte « Sessions » prend toute la largeur (une ligne par session).
  const planning = missing.length > 0 && hasPermission(user, 'sessions.manage');
  const staffName = new Map((staff.data ?? []).map((person) => [person.id, `${person.first_name} ${person.last_name}`]));
  const canManage = hasPermission(user, 'groups.manage');
  const canLink = hasPermission(user, 'participants.link_organization');
  const status = groupStatusBadge(group.status, group.start_date);
  // Présences comptées sur les seules sessions terminées, comme le dénominateur (et comme l'espace organisme).
  const completedIds = new Set((sessions.data ?? []).filter((session) => session.status === 'completed').map((session) => session.id));
  const surveyDates = satisfactionWindow({
    status: group.status,
    endDate: group.end_date,
    sessions: (sessions.data ?? []).map((session) => ({ number: session.number, status: session.status, date: session.scheduled_date })),
  });
  const attended = (participantId: string) =>
    (attendance ?? []).filter(
      (row) => row.participant_id === participantId && completedIds.has(row.session_id) && ['present', 'late', 'left_early'].includes(row.status),
    ).length;

  const alerts = dropoutAlerts(
    activeMembers.map((member) => member.participants!.id),
    (sessions.data ?? []).map((session) => ({ id: session.id, status: session.status, date: session.scheduled_date, number: session.number })),
    (attendance ?? []).map((row) => ({ sessionId: row.session_id, participantId: row.participant_id, status: row.status })),
  );
  const memberName = new Map(activeMembers.map((member) => [member.participants!.id, `${member.participants!.first_name} ${member.participants!.last_name}`]));

  return (
    <>
      <PageHeader
        back={
          <Link href="/formateur/groupes" className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink">
            <ArrowLeft className="size-4" aria-hidden />
            Groupes
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            {group.name}
            <Badge variant={status.variant}>{status.label}</Badge>
          </span>
        }
        description={[group.programs?.name, group.organizations?.name ?? 'Sans organisme', group.start_date ? `${formatDate(group.start_date)} – ${formatDate(group.end_date, '…')}` : null].filter(Boolean).join(' · ')}
        actions={
          canManage ? (
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">
                  <Pencil aria-hidden />
                  Modifier
                </Button>
              </DialogTrigger>
              <DialogContent title="Modifier le groupe">
                <GroupForm
                  action={updateGroup.bind(null, group.id)}
                  programs={programs.data ?? []}
                  organizations={organizations.data ?? []}
                  submitLabel="Enregistrer"
                  withStatus
                  initial={{ name: group.name, programId: group.program_id, organizationId: group.organization_id, startDate: group.start_date, endDate: group.end_date, status: group.status }}
                />
              </DialogContent>
            </Dialog>
          ) : null
        }
      />

      {cree ? (
        <Notice variant="success" className="mb-6" title="Groupe créé">
          Ajoutez maintenant les participants, puis planifiez les sessions du programme.
        </Notice>
      ) : null}
      {planifie ? (
        <Notice variant="success" className="mb-6" title={`${planifie} session${Number(planifie) > 1 ? 's' : ''} créée${Number(planifie) > 1 ? 's' : ''}`}>
          Ajustez si besoin les dates et horaires depuis chaque session.
        </Notice>
      ) : null}

      <div className="space-y-6">
        {alerts.length > 0 ? (
          <Notice variant="warning" title={`À relancer (${alerts.length})`}>
            <p>Participants absents à plusieurs séances terminées consécutives, ou absents sans motif à la dernière séance. Prenez de leurs nouvelles.</p>
            <ul className="mt-2 space-y-1">
              {alerts.map((alert) => (
                <li key={alert.participantId} className="flex flex-wrap items-center gap-x-2">
                  <BellRing className="size-4 text-warning" aria-hidden />
                  <Link href={`/formateur/participants/${alert.participantId}`} className="font-semibold text-ink hover:underline">
                    {memberName.get(alert.participantId)}
                  </Link>
                  <span>· {alert.reasons.map((reason) => DROPOUT_REASON_LABELS[reason]).join(', ')}{alert.trailingAbsences >= 2 ? ` (${alert.trailingAbsences} séances)` : ''}</span>
                </li>
              ))}
            </ul>
          </Notice>
        ) : null}
        <Card>
          <CardHeader
            title={`Participants (${activeMembers.length}/${capacity})`}
            description={[
              seats === 0 ? 'Le groupe est complet.' : `${seats} place${seats > 1 ? 's' : ''} restante${seats > 1 ? 's' : ''}.`,
              activeMembers.length < min ? `Le fonctionnement recommandé prévoit au moins ${min} participants.` : null,
            ]
              .filter(Boolean)
              .join(' ')}
            action={
              canManage ? (
                <AddMemberDialog
                  groupId={group.id}
                  full={seats === 0 && activeMembers.length >= max}
                  candidates={(candidates.data ?? [])
                    .filter((candidate) => !memberIds.has(candidate.id))
                    .map((candidate) => ({ id: candidate.id, label: `${candidate.last_name} ${candidate.first_name}${candidate.email ? ` · ${candidate.email}` : ''}` }))}
                />
              ) : null
            }
          />
          <CardBody className="px-0 pb-2 sm:px-0">
            {activeMembers.length > 0 ? (
              <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <Th>Participant</Th>
                      <Th>Compte</Th>
                      <Th>Organisme</Th>
                      <Th className="text-right">Présences</Th>
                      <Th className="text-right">
                        <span className="sr-only">Actions</span>
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeMembers.map(({ participants: person }) => {
                      const name = `${person!.first_name} ${person!.last_name}`;
                      return (
                        <Tr key={person!.id}>
                          <Td>
                            <div className="flex items-center gap-3">
                              <Avatar person={person} size="sm" />
                              <div className="min-w-0">
                                <Link href={`/formateur/participants/${person!.id}`} className="font-medium text-ink hover:text-petrol-700 hover:underline">
                                  {name}
                                </Link>
                                <span className="block truncate text-sm text-ink-subtle">{person!.email}</span>
                              </div>
                            </div>
                          </Td>
                          <Td>{person!.user_id ? <Badge variant="success">Créé</Badge> : <Badge variant="outline">Invité</Badge>}</Td>
                          <Td>
                            <OrganizationSelect
                              participantId={person!.id}
                              groupId={group.id}
                              value={person!.organization_id}
                              organizations={organizations.data ?? []}
                              disabled={!canLink}
                              name={name}
                            />
                          </Td>
                          <Td className="text-right tabular-nums">{attended(person!.id)}/{completedIds.size}</Td>
                          <Td className="text-right">
                            {canManage ? (
                              <div className="flex justify-end gap-1">
                                <DropoutDialog groupId={group.id} participantId={person!.id} name={name} />
                                <MemberActions groupId={group.id} participantId={person!.id} name={name} removed={false} />
                              </div>
                            ) : null}
                          </Td>
                        </Tr>
                      );
                    })}
                  </tbody>
                </Table>
              </TableWrap>
            ) : (
              <EmptyState title="Aucun participant" description="Ajoutez les personnes qui suivront ce groupe." />
            )}
            {droppedMembers.length > 0 ? (
              <details className="border-t border-line px-5 py-3 sm:px-6" open>
                <summary className="cursor-pointer text-sm font-semibold text-ink-muted">{droppedMembers.length} abandon(s) en cours de parcours</summary>
                <ul className="mt-2 space-y-2">
                  {droppedMembers.map((member) => {
                    const person = member.participants!;
                    const name = `${person.first_name} ${person.last_name}`;
                    return (
                      <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 text-[0.9375rem]">
                        <span className="min-w-0">
                          <Link href={`/formateur/participants/${person.id}`} className="font-medium text-ink hover:underline">{name}</Link>
                          <span className="block text-sm text-ink-muted">
                            {dropReasonLabel(member.drop_reason)} · {formatDate(member.dropped_at)}
                            {member.drop_details ? ` · ${member.drop_details}` : ''}
                          </span>
                        </span>
                        {canManage ? (
                          <span className="flex gap-1">
                            <DropoutDialog groupId={group.id} participantId={person.id} name={name} existing={{ reason: member.drop_reason, details: member.drop_details, droppedAt: member.dropped_at }} />
                            <MemberActions groupId={group.id} participantId={person.id} name={name} removed />
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </details>
            ) : null}
            {removedMembers.length > 0 ? (
              <details className="border-t border-line px-5 py-3 sm:px-6">
                <summary className="cursor-pointer text-sm font-semibold text-ink-muted">{removedMembers.length} participant(s) retiré(s) (erreur d’inscription)</summary>
                <ul className="mt-2 space-y-2">
                  {removedMembers.map(({ participants: person }) => (
                    <li key={person!.id} className="flex items-center justify-between gap-3 text-[0.9375rem]">
                      <span>{person!.first_name} {person!.last_name}</span>
                      {canManage ? <MemberActions groupId={group.id} participantId={person!.id} name={`${person!.first_name} ${person!.last_name}`} removed /> : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </CardBody>
        </Card>

        {canReferrals || user.role === 'admin' ? (
          <Card>
            <CardHeader
              title="Places et liste d’attente"
              description={`${seats} place${seats > 1 ? 's' : ''} restante${seats > 1 ? 's' : ''} sur ${capacity}. Personnes orientées en attente, compatibles avec ce groupe (programme, créneaux des séances à venir, date souhaitée).`}
            />
            <CardBody className="space-y-4 pt-3">
              {user.role === 'admin' ? <CapacityForm groupId={group.id} capacity={group.capacity} max={max} /> : null}
              {canReferrals ? (
                proposals.length > 0 ? (
                  <ul className="divide-y divide-line">
                    {proposals.map(({ candidate, match }) => {
                      const name = `${candidate.first_name} ${candidate.last_name}`;
                      return (
                        <li key={candidate.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <span className="min-w-0">
                            <Link href={`/formateur/orientations/${candidate.id}`} className="font-medium text-ink hover:underline">
                              {name}
                            </Link>{' '}
                            <ReferralStatusBadge status={candidate.status} />
                            <span className="block text-sm text-ink-muted">
                              {[
                                candidate.organizations?.name,
                                [...labelsOf(candidate.availability_days, DAYS), ...labelsOf(candidate.availability_slots, SLOTS)].join(', ') || null,
                                match.reasons.join(' · '),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </span>
                          {canManage ? <WaitlistAssignButton referralId={candidate.id} groupId={group.id} name={name} disabled={seats === 0} /> : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-[0.9375rem] text-ink-muted">Aucune personne en attente compatible avec ce groupe.</p>
                )
              ) : null}
            </CardBody>
          </Card>
        ) : null}

        <div className={cn('grid gap-6', !planning && 'lg:grid-cols-[1.5fr_1fr]')}>
          <Card>
            <CardHeader title="Sessions" description={`${(sessions.data ?? []).length} sur ${(outline.data ?? []).length} planifiées`} />
            <CardBody className="pt-3">
              {(sessions.data ?? []).length > 0 ? (
                <ul className="divide-y divide-line">
                  {sessions.data!.map((session) => (
                    <li key={session.id}>
                      <Link href={`/formateur/sessions/${session.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3 hover:text-petrol-700">
                        <span className="flex items-center gap-3">
                          <span className="pixel-corners flex size-8 shrink-0 items-center justify-center bg-petrol-100 font-display text-sm font-semibold text-petrol-800">{session.number}</span>
                          <span>
                            <span className="block font-medium">{(outline.data ?? []).find((item) => item.id === session.program_session_id)?.title}</span>
                            <span className="flex items-center gap-1.5 text-sm text-ink-muted">
                              <CalendarDays className="size-3.5" aria-hidden />
                              {formatDate(session.scheduled_date)} · {formatTimeRange(session.start_time, session.end_time)}
                            </span>
                          </span>
                        </span>
                        <SessionStatusBadge status={session.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {planning ? (
                <div className={(sessions.data ?? []).length > 0 ? 'mt-4 border-t border-line pt-4' : ''}>
                  {/* Nouvelles valeurs de départ si les sessions manquantes ou la date de début changent entre-temps. */}
                  <PlanSessionsForm
                    key={`${group.start_date}:${missing.map((item) => item.number).join('-')}`}
                    groupId={group.id}
                    missing={missing}
                    defaultStart={group.start_date}
                  />
                </div>
              ) : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Formateurs" description="Les attributions sont gérées par l’administrateur." />
            <CardBody className="pt-3">
              <ul className="space-y-3">
                {(trainers.data ?? []).map((trainer) => (
                  <li key={trainer.trainer_id} className="flex items-center gap-3">
                    <Avatar person={{ first_name: staffName.get(trainer.trainer_id)?.split(' ')[0], last_name: staffName.get(trainer.trainer_id)?.split(' ')[1] }} size="sm" />
                    <span className="text-[0.9375rem]">{staffName.get(trainer.trainer_id) ?? 'Formateur'}</span>
                    {trainer.is_lead ? <Badge variant="petrol">Référent</Badge> : null}
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </div>

        <section aria-labelledby="satisfaction-titre">
          <h2 id="satisfaction-titre" className="text-[1.25rem] font-semibold tracking-[-0.01em]">
            Satisfaction
          </h2>
          <p className="mb-4 text-sm text-ink-muted">
            {surveyDates.endDate
              ? `Programme terminé le ${formatDate(surveyDates.endDate)} · enquête à froid ${surveyDates.coldOpen ? 'ouverte' : `à partir du ${formatDate(surveyDates.coldOpensOn)}`}.`
              : 'L’enquête à chaud s’ouvrira à la fin de la dernière séance, l’enquête à froid 90 jours plus tard.'}{' '}
            Résultats regroupés et anonymes ; les commentaires libres n’apparaissent qu’à partir de 3 réponses.
          </p>
          <SatisfactionResults summaries={satisfaction.summaries} />
        </section>
      </div>
    </>
  );
}
