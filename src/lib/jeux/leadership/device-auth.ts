import 'server-only';

import type { NextResponse } from 'next/server';

import type { PermissionCode } from '@/lib/auth/roles';

import { error, serviceDb } from '../http';
import { canManageGames } from '../guards';
import type { Db } from '../data';

import { bearerToken, secretHash, tokenUsable } from './pairing';

export type Device = { id: string; ownerId: string; expiresAt: string };

/**
 * Garde des routes appelées par le jeu : jeton d'appareil (`Authorization: Bearer`), jamais de cookie.
 * Le jeton doit être délivré, non révoqué, non expiré ; l'animateur qui a appairé le poste doit TOUJOURS être un
 * formateur ou administrateur actif avec `games.manage` (vérifié à chaque appel : un compte désactivé ou une
 * permission retirée coupe le poste immédiatement). Réponse 401 neutre dans tous les cas de refus.
 */
export async function requireDevice(request: Request): Promise<{ ok: true; device: Device; db: Db } | { ok: false; response: NextResponse }> {
  const refused = { ok: false as const, response: error('Poste non appairé ou appairage expiré.', 401) };
  const token = bearerToken(request.headers.get('authorization'));
  if (!token) return refused;
  const db = serviceDb();
  const { data: row, error: readError } = await db
    .from('game_leadership_devices')
    .select('id, owner_id, pairing_expires_at, approved_at, token_hash, expires_at, revoked_at')
    .eq('token_hash', secretHash(token))
    .maybeSingle();
  if (readError) throw readError;
  if (!row || !row.owner_id || !tokenUsable(row, Date.now())) return refused;

  const { data: owner, error: ownerError } = await db
    .from('profiles')
    .select('id, role, status, roles ( role_permissions ( permission_code ) )')
    .eq('id', row.owner_id)
    .maybeSingle();
  if (ownerError) throw ownerError;
  const permissions = (owner?.roles?.role_permissions ?? []).map((p) => p.permission_code as PermissionCode);
  if (!owner || !canManageGames({ id: owner.id, role: owner.role, status: owner.status, permissions })) return refused;

  await db.from('game_leadership_devices').update({ last_used_at: new Date().toISOString() }).eq('id', row.id);
  return { ok: true, device: { id: row.id, ownerId: row.owner_id, expiresAt: row.expires_at! }, db };
}
