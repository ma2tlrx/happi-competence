import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { Button } from '@/components/ui/button';
import Link from '@/components/ui/link';
import { Avatar, Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, Table, TableWrap, Td, Th, Tr } from '@/components/ui/primitives';
import { auditActionLabel, auditDetails } from '@/lib/audit-labels';
import { ROLE_LABELS } from '@/lib/auth/roles';
import type { Role } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { formatDate, formatDateTime, isUuid } from '@/lib/utils';

import { ResetMfaButton, RoleSelect, UserStatusButton } from '../../admin-client';

export const metadata: Metadata = { title: 'Profil utilisateur' };

const GROUP_STATUS: Record<string, string> = { planned: 'Prévu', active: 'En cours', completed: 'Terminé', archived: 'Archivé' };

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr]">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-[0.9375rem] break-words text-ink">{children}</dd>
    </div>
  );
}

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const me = await requireRole('admin');
  const supabase = await createClient();

  const { data: user } = await supabase
    .from('profiles')
    .select('id, first_name, last_name, email, phone, role, status, is_demo, terms_accepted_at, privacy_consent_at, consent_version, created_at, updated_at')
    .eq('id', id)
    .maybeSingle();
  if (!user) notFound();

  const [{ data: participant }, { data: membership }, { data: trained }, { data: logs }] = await Promise.all([
    supabase.from('participants').select('id, status, created_at, organizations(name)').eq('user_id', id).maybeSingle(),
    supabase.from('organization_members').select('member_role, organizations(id, name)').eq('user_id', id).maybeSingle(),
    supabase.from('group_trainers').select('is_lead, groups(id, name, start_date, status)').eq('trainer_id', id),
    supabase.from('audit_logs').select('id, occurred_at, action, metadata').eq('actor_id', id).order('occurred_at', { ascending: false }).limit(20),
  ]);

  const name = `${user.first_name} ${user.last_name}`.trim() || user.email;
  const self = user.id === me.id;
  const one = <T,>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? value[0] ?? null : value ?? null);
  const participantOrg = one(participant?.organizations as { name: string } | { name: string }[] | null);
  const org = one(membership?.organizations as { id: string; name: string } | { id: string; name: string }[] | null);
  const groups = (trained ?? [])
    .map((row) => ({ lead: row.is_lead, group: one(row.groups as { id: string; name: string; start_date: string | null; status: string } | { id: string; name: string; start_date: string | null; status: string }[] | null) }))
    .filter((row) => row.group)
    .sort((a, b) => (b.group!.start_date ?? '').localeCompare(a.group!.start_date ?? ''));

  return (
    <>
      <PageHeader
        title={name}
        description={ROLE_LABELS[user.role as Role] ?? user.role}
        back={<Link href="/admin/utilisateurs" className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Utilisateurs</Link>}
        actions={
          <>
            <ResetMfaButton userId={user.id} name={name} disabled={self} />
            <UserStatusButton userId={user.id} status={user.status} name={name} disabled={self} />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardBody className="flex items-center gap-4">
            <Avatar person={{ first_name: user.first_name, last_name: user.last_name }} size="lg" />
            <div className="min-w-0">
              <p className="font-display text-xl font-semibold">
                {name}
                {user.is_demo ? <Badge variant="outline" className="ml-2 align-middle">Démo</Badge> : null}
              </p>
              <p className="break-all text-ink-muted">{user.email}</p>
            </div>
          </CardBody>
          <CardBody className="border-t border-line pt-2">
            <dl className="divide-y divide-line">
              <Item label="Rôle"><RoleSelect userId={user.id} role={user.role} disabled={self} /></Item>
              <Item label="Statut">{user.status === 'active' ? <Badge variant="success">Actif</Badge> : <Badge variant="danger">Désactivé</Badge>}</Item>
              <Item label="Adresse e-mail"><a href={`mailto:${user.email}`} className="hover:underline">{user.email}</a></Item>
              <Item label="Téléphone">{user.phone ? <a href={`tel:${user.phone}`} className="hover:underline">{user.phone}</a> : '—'}</Item>
              <Item label="Compte créé le">{formatDate(user.created_at)}</Item>
              <Item label="Dernière mise à jour">{formatDate(user.updated_at)}</Item>
              <Item label="Conditions d’utilisation">{user.terms_accepted_at ? `Acceptées le ${formatDate(user.terms_accepted_at)}` : 'Non acceptées'}</Item>
              <Item label="Consentement données">{user.privacy_consent_at ? `Donné le ${formatDate(user.privacy_consent_at)}${user.consent_version ? ` (version ${user.consent_version})` : ''}` : 'Non donné'}</Item>
            </dl>
          </CardBody>
        </Card>

        <div className="grid content-start gap-6">
          {participant ? (
            <Card>
              <CardHeader
                title="Parcours participant"
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/formateur/participants/${participant.id}`}><ExternalLink aria-hidden />Fiche complète</Link>
                  </Button>
                }
              />
              <CardBody className="pt-0">
                <dl className="divide-y divide-line">
                  <Item label="Organisme">{participantOrg?.name ?? 'Aucun rattachement'}</Item>
                  <Item label="Statut participant">{participant.status === 'active' ? 'Actif' : participant.status === 'invited' ? 'Invité' : 'Archivé'}</Item>
                  <Item label="Inscrit le">{formatDate(participant.created_at)}</Item>
                </dl>
              </CardBody>
            </Card>
          ) : null}

          {org ? (
            <Card>
              <CardHeader title="Organisme" />
              <CardBody className="pt-0">
                <dl className="divide-y divide-line">
                  <Item label="Structure">{org.name}</Item>
                  <Item label="Rôle dans la structure">{membership?.member_role === 'owner' ? 'Responsable' : 'Membre'}</Item>
                </dl>
              </CardBody>
            </Card>
          ) : null}

          {user.role === 'formateur' || user.role === 'admin' || groups.length ? (
            <Card>
              <CardHeader title="Groupes animés" description={groups.length ? `${groups.length} groupe${groups.length > 1 ? 's' : ''}` : undefined} />
              {groups.length ? (
                <CardBody className="pt-0">
                  <ul className="divide-y divide-line">
                    {groups.map(({ group, lead }) => (
                      <li key={group!.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <Link href={`/formateur/groupes/${group!.id}`} className="font-medium hover:text-petrol-700 hover:underline">{group!.name}</Link>
                        <span className="flex items-center gap-2 text-sm text-ink-muted">
                          {lead ? <Badge variant="outline">Référent</Badge> : null}
                          {GROUP_STATUS[group!.status] ?? group!.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              ) : (
                <CardBody className="pt-0 text-sm text-ink-muted">Aucun groupe attribué.</CardBody>
              )}
            </Card>
          ) : null}
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader title="Activité récente" description="Les 20 dernières actions de ce compte." />
        {(logs ?? []).length ? (
          <TableWrap>
            <Table>
              <thead><tr><Th>Date</Th><Th>Action</Th><Th>Détails</Th></tr></thead>
              <tbody>
                {logs!.map((log) => (
                  <Tr key={log.id}>
                    <Td className="text-sm whitespace-nowrap">{formatDateTime(log.occurred_at)}</Td>
                    <Td className="text-sm">{auditActionLabel(log.action)}</Td>
                    <Td className="max-w-xs text-xs break-words text-ink-muted">{auditDetails(log.metadata)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        ) : (
          <EmptyState title="Aucune activité enregistrée" />
        )}
      </Card>
    </>
  );
}
