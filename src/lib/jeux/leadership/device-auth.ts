import 'server-only';

import type { NextResponse } from 'next/server';

import type { PermissionCode } from '@/lib/auth/roles';

import { error, serviceDb } from '../http';
import { canManageGames } from '../guards';
import type { Db } from '../data';

import { bearerToken, secretHash, tokenUsable } from './pairing';

export type Device = { id: string; ownerId: string; expiresAt: string };

const REFUSED = 'Poste non appairé ou appairage expiré.';

/**
 * Poste correspondant au jeton : délivré, non révoqué, non expiré, et dont l'animateur est TOUJOURS un formateur ou
 * administrateur actif avec `games.manage` (vérifié à chaque appel : un compte désactivé coupe le poste).
 */
async function findDevice(db: Db, token: string): Promise<Device | null> {
  const { data: row, error: readError } = await db
    .from('game_leadership_devices')
    .select('id, owner_id, pairing_expires_at, approved_at, token_hash, expires_at, revoked_at')
    .eq('token_hash', secretHash(token))
    .maybeSingle();
  if (readError) throw readError;
  if (!row || !row.owner_id || !tokenUsable(row, Date.now())) return null;
  if (!(await ownerCanManage(db, row.owner_id))) return null;
  await db.from('game_leadership_devices').update({ last_used_at: new Date().toISOString() }).eq('id', row.id);
  return { id: row.id, ownerId: row.owner_id, expiresAt: row.expires_at! };
}

async function ownerCanManage(db: Db, ownerId: string): Promise<boolean> {
  const { data: owner, error: ownerError } = await db
    .from('profiles')
    .select('id, role, status, roles ( role_permissions ( permission_code ) )')
    .eq('id', ownerId)
    .maybeSingle();
  if (ownerError) throw ownerError;
  if (!owner) return false;
  const permissions = (owner.roles?.role_permissions ?? []).map((p) => p.permission_code as PermissionCode);
  return canManageGames({ id: owner.id, role: owner.role, status: owner.status, permissions });
}

/**
 * Garde des routes appelées par le jeu : jeton d'appareil (`Authorization: Bearer`), jamais de cookie.
 * Réponse 401 neutre dans tous les cas de refus.
 */
export async function requireDevice(request: Request): Promise<{ ok: true; device: Device; db: Db } | { ok: false; response: NextResponse }> {
  const token = bearerToken(request.headers.get('authorization'));
  if (!token) return { ok: false, response: error(REFUSED, 401) };
  const db = serviceDb();
  const device = await findDevice(db, token);
  return device ? { ok: true, device, db } : { ok: false, response: error(REFUSED, 401) };
}

export type GameRow = { id: string; owner_id: string; status: string; device_id: string | null };

/**
 * Garde des routes d'une partie. `device` : jeton du poste dont l'animateur possède la partie (places).
 * `upload` : idem, ou jeton d'envoi de CETTE partie (7 jours) pour l'envoi différé des données ; le compte de
 * l'animateur est revérifié dans les deux cas. Partie absente, d'un autre animateur ou annulée : 404.
 */
export async function requireGame(
  request: Request,
  gameId: string | null,
  mode: 'device' | 'upload',
): Promise<{ ok: true; game: GameRow; db: Db } | { ok: false; response: NextResponse }> {
  const token = bearerToken(request.headers.get('authorization'));
  if (!token) return { ok: false, response: error(REFUSED, 401) };
  if (!gameId) return { ok: false, response: error('Partie introuvable', 404) };
  const db = serviceDb();
  const { data: game, error: readError } = await db
    .from('game_leadership_games')
    .select('id, owner_id, status, device_id, upload_token_hash, upload_expires_at')
    .eq('id', gameId)
    .maybeSingle();
  if (readError) throw readError;

  let allowed: boolean;
  const device = await findDevice(db, token);
  const uploadMatches =
    mode === 'upload' &&
    !!game?.upload_token_hash &&
    !!game.upload_expires_at &&
    game.upload_token_hash === secretHash(token) &&
    Date.parse(game.upload_expires_at) > Date.now();
  if (device) allowed = !!game && game.owner_id === device.ownerId;
  else if (uploadMatches) allowed = await ownerCanManage(db, game!.owner_id);
  else return { ok: false, response: error(REFUSED, 401) };

  if (!game || !allowed || game.status === 'cancelled') return { ok: false, response: error('Partie introuvable', 404) };
  return { ok: true, game: { id: game.id, owner_id: game.owner_id, status: game.status, device_id: game.device_id }, db };
}
