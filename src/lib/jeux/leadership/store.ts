import 'server-only';

import type { Db } from '../data';

import { DEVICE_TOKEN_TTL_MS, newCode, newSecret, newUserCode, PAIRING_TTL_MS, secretHash, UPLOAD_TOKEN_TTL_MS } from './pairing';

const UNIQUE_VIOLATION = '23505';

/** Nouvelle demande d'appairage. Renvoie le secret (remis au jeu seulement) et le code à afficher. */
export async function createPairing(db: Db, now: number): Promise<{ deviceCode: string; userCode: string; expiresAt: string } | null> {
  const expiresAt = new Date(now + PAIRING_TTL_MS).toISOString();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const deviceCode = newSecret();
    const userCode = newUserCode();
    const { error } = await db
      .from('game_leadership_devices')
      .insert({ user_code: userCode, device_code_hash: secretHash(deviceCode), pairing_expires_at: expiresAt });
    if (!error) return { deviceCode, userCode, expiresAt };
    if (error.code !== UNIQUE_VIOLATION) throw error;
  }
  return null;
}

export const DEVICE_COLUMNS = 'id, owner_id, pairing_expires_at, approved_at, token_hash, expires_at, revoked_at';

/**
 * Approbation par l'animateur : seulement si la demande est encore en attente (contrôle répété dans la requête
 * de mise à jour, pour qu'un second animateur ne puisse pas « reprendre » un poste déjà approuvé).
 */
export async function approvePairing(db: Db, deviceId: string, ownerId: string, now: number): Promise<boolean> {
  const { data, error } = await db
    .from('game_leadership_devices')
    .update({ owner_id: ownerId, approved_at: new Date(now).toISOString() })
    .eq('id', deviceId)
    .is('approved_at', null)
    .is('revoked_at', null)
    .gt('pairing_expires_at', new Date(now).toISOString())
    .select('id');
  if (error) throw error;
  return (data?.length ?? 0) === 1;
}

/** Délivre le jeton d'appareil, une seule fois (la mise à jour exige qu'aucun jeton n'ait encore été délivré). */
export async function issueToken(db: Db, deviceId: string, now: number): Promise<{ token: string; expiresAt: string } | null> {
  const token = newSecret();
  const expiresAt = new Date(now + DEVICE_TOKEN_TTL_MS).toISOString();
  const { data, error } = await db
    .from('game_leadership_devices')
    .update({ token_hash: secretHash(token), token_issued_at: new Date(now).toISOString(), expires_at: expiresAt })
    .eq('id', deviceId)
    .is('token_hash', null)
    .is('revoked_at', null)
    .not('approved_at', 'is', null)
    .select('id');
  if (error) throw error;
  return (data?.length ?? 0) === 1 ? { token, expiresAt } : null;
}

/** Nouvelle partie au nom de l'animateur qui a appairé le poste. */
export async function createGame(
  db: Db,
  input: { ownerId: string; deviceId: string; scenarioId: string; scenarioVersion: string; gameVersion: string },
): Promise<{ gameId: string; code: string; uploadToken: string; uploadExpiresAt: string } | null> {
  // Jeton d'envoi de cette partie seulement : permet de finir l'envoi des données après l'expiration du poste (12 h).
  const uploadToken = newSecret();
  const uploadExpiresAt = new Date(Date.now() + UPLOAD_TOKEN_TTL_MS).toISOString();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = newCode(6);
    const { data, error } = await db
      .from('game_leadership_games')
      .insert({
        owner_id: input.ownerId,
        device_id: input.deviceId,
        code,
        scenario_id: input.scenarioId,
        scenario_version: input.scenarioVersion,
        game_version: input.gameVersion,
        upload_token_hash: secretHash(uploadToken),
        upload_expires_at: uploadExpiresAt,
      })
      .select('id')
      .single();
    if (!error) return { gameId: data.id, code, uploadToken, uploadExpiresAt };
    if (error.code !== UNIQUE_VIOLATION) throw error;
  }
  return null;
}

/** Purge opportuniste des postes expirés : sans effet sur la réponse si elle échoue. */
export async function purgeExpiredDevices(db: Db): Promise<void> {
  try {
    await db.rpc('purge_expired_leadership_devices');
  } catch (cause) {
    console.error('[jeux] purge des postes HAPPI Leadership impossible', cause);
  }
}
