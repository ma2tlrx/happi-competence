import 'server-only';

import { redirect } from 'next/navigation';
import { cache } from 'react';

import { createClient } from '@/lib/supabase/server';

import { MFA_CHALLENGE_PATH, MFA_SETUP_PATH, mfaStep, parseAssuranceLevel, parseMfaStatus, type MfaState } from './mfa';
import { isRole, ROLE_HOME, type OrganizationStatus, type PermissionCode, type Role } from './roles';

export type CurrentUser = {
  id: string;
  email: string;
  role: Role;
  firstName: string;
  lastName: string;
  phone: string | null;
  status: 'active' | 'disabled';
  isDemo: boolean;
  /** Fiche participant liée au compte (rôle participant). */
  participantId: string | null;
  /** Structure de rattachement (rôle organisme). */
  organization: { id: string; name: string; status: OrganizationStatus; memberRole: 'owner' | 'member' } | null;
  permissions: PermissionCode[];
  /** Compte créé pour un accès professionnel mais dont le code n'a pas encore été activé. */
  awaitingAccessCode: boolean;
  /** Double authentification : niveau de la session, facteur actif, obligation pour ce rôle. */
  mfa: MfaState;
};

/**
 * Utilisateur courant, vérifié auprès du serveur d'authentification.
 * Mis en cache pour la durée de la requête : plusieurs appels ne coûtent qu'une lecture.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  // Le filtre d'entrée (src/proxy.ts) a déjà vérifié et rafraîchi la session (getClaims). Ici, on lit le jeton de la
  // session SANS appel réseau : tant que le projet Supabase signe ses jetons avec l'ancien secret partagé (HS256),
  // getClaims() rappelait le serveur d'authentification à chaque page, en plus du filtre d'entrée.
  // Sûr : rien n'est accordé sur la foi de ce jeton seul. La lecture du compte ci-dessous (my_session_context, ou
  // l'ancienne lecture en quatre requêtes) passe par la base, qui VÉRIFIE la signature et l'expiration du même jeton
  // et ne renvoie rien sinon ; un jeton falsifié donne donc « non connecté ».
  const { data: sessionData } = await supabase.auth.getSession();
  const claims = sessionData.session ? decodeClaims(sessionData.session.access_token) : null;
  if (!claims?.sub) return null;
  const user = { id: claims.sub, user_metadata: (claims.user_metadata ?? {}) as Record<string, unknown> };

  const context = await loadSessionContext(supabase, user.id);
  if (!context) return null;
  const { profile, participantId, organization, permissions, mfaStatus } = context;

  return {
    id: user.id,
    email: profile.email,
    role: profile.role,
    firstName: profile.first_name,
    lastName: profile.last_name,
    phone: profile.phone,
    status: profile.status as 'active' | 'disabled',
    isDemo: profile.is_demo,
    participantId: profile.role === 'participant' ? participantId : null,
    organization: profile.role === 'organisme' ? organization : null,
    permissions,
    awaitingAccessCode: profile.role === 'participant' && !participantId && user.user_metadata?.account_type === 'pro',
    // Le niveau vient du jeton vérifié ; facteur et obligation viennent de la base.
    mfa: { ...parseMfaStatus(mfaStatus, parseAssuranceLevel(claims.aal)), aal: parseAssuranceLevel(claims.aal) },
  };
});

type TokenClaims = { sub?: string; aal?: string; user_metadata?: unknown };

/** Contenu d'un jeton JWT, sans vérification de signature (voir getCurrentUser : la base la vérifie). */
function decodeClaims(token: string): TokenClaims | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown;
    return value && typeof value === 'object' ? (value as TokenClaims) : null;
  } catch {
    return null;
  }
}

type SessionContext = {
  profile: { email: string; role: Role; first_name: string; last_name: string; phone: string | null; status: string; is_demo: boolean };
  participantId: string | null;
  organization: CurrentUser['organization'];
  permissions: PermissionCode[];
  mfaStatus: unknown;
};

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Compte connecté en UNE requête (fonction my_session_context) : quand plusieurs personnes utilisent le site en même temps,
 * chaque page et chaque appel d'API ne coûtent plus qu'un aller-retour vers la base pour connaître le compte. Si la fonction
 * n'existe pas encore (migration pas encore appliquée), on revient à l'ancienne lecture en quatre requêtes parallèles.
 */
async function loadSessionContext(supabase: ServerClient, userId: string): Promise<SessionContext | null> {
  const { data, error } = await supabase.rpc('my_session_context');
  if (!error) return parseSessionContext(data);
  return legacySessionContext(supabase, userId);
}

function parseSessionContext(value: unknown): SessionContext | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const profile = record.profile as SessionContext['profile'] | undefined;
  if (!profile || !isRole(profile.role)) return null;
  const membership = record.membership as { member_role?: string; id?: string; name?: string; status?: string } | null | undefined;
  return {
    profile,
    participantId: typeof record.participant_id === 'string' ? record.participant_id : null,
    organization: membership?.id
      ? { id: membership.id, name: membership.name ?? '', status: membership.status as OrganizationStatus, memberRole: membership.member_role === 'owner' ? 'owner' : 'member' }
      : null,
    permissions: Array.isArray(record.permissions) ? (record.permissions.filter((code) => typeof code === 'string') as PermissionCode[]) : [],
    mfaStatus: record.mfa ?? null,
  };
}

async function legacySessionContext(supabase: ServerClient, userId: string): Promise<SessionContext | null> {
  const [profileResult, participant, membership, mfaStatus] = await Promise.all([
    supabase.from('profiles').select('*, roles ( role_permissions ( permission_code ) )').eq('id', userId).maybeSingle(),
    supabase.from('participants').select('id').eq('user_id', userId).maybeSingle(),
    supabase.from('organization_members').select('member_role, organizations ( id, name, status )').eq('user_id', userId).maybeSingle(),
    supabase.rpc('my_mfa_status'),
  ]);
  const profile = profileResult.data;
  if (!profile || !isRole(profile.role)) return null;
  const org = membership.data?.organizations;
  return {
    profile: { email: profile.email, role: profile.role, first_name: profile.first_name, last_name: profile.last_name, phone: profile.phone, status: profile.status, is_demo: profile.is_demo },
    participantId: participant.data?.id ?? null,
    organization: org ? { id: org.id, name: org.name, status: org.status as OrganizationStatus, memberRole: membership.data!.member_role as 'owner' | 'member' } : null,
    permissions: (profile.roles?.role_permissions ?? []).map((row) => row.permission_code as PermissionCode),
    mfaStatus: mfaStatus.error ? null : mfaStatus.data,
  };
}

/** Page d'accueil de l'espace correspondant au compte. */
export function homePathFor(user: CurrentUser) {
  if (user.status !== 'active') return '/compte-desactive';
  const step = mfaStep(user.mfa);
  if (step === 'challenge') return MFA_CHALLENGE_PATH;
  if (step === 'enroll') return `${MFA_SETUP_PATH}?obligatoire=1`;
  if (user.awaitingAccessCode) return '/acces-pro';
  return ROLE_HOME[user.role];
}

/**
 * Exige un utilisateur connecté et actif. Un compte protégé par la double
 * authentification doit avoir saisi son code (session aal2).
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/connexion');
  if (user.status !== 'active') redirect('/compte-desactive');
  if (mfaStep(user.mfa) === 'challenge') redirect(MFA_CHALLENGE_PATH);
  return user;
}

/**
 * Exige l'un des rôles indiqués. Un utilisateur d'un autre rôle est renvoyé vers
 * son propre espace. L'administrateur a accès à l'espace formateur.
 */
export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.awaitingAccessCode) redirect('/acces-pro');
  // Double authentification exigée pour ce rôle (paramètre administrateur) : activation d'abord.
  if (mfaStep(user.mfa) === 'enroll') redirect(`${MFA_SETUP_PATH}?obligatoire=1`);
  if (!roles.includes(user.role)) redirect(homePathFor(user));
  return user;
}

export function hasPermission(user: CurrentUser, permission: PermissionCode) {
  return user.role === 'admin' || user.permissions.includes(permission);
}
