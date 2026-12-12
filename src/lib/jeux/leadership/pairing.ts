/**
 * Appairage d'un poste au jeu HAPPI Leadership : logique pure (secrets, codes, empreintes, état d'un poste).
 * Le jeu (Unity) ne détient jamais de clé Supabase : il reçoit un jeton d'appareil opaque, dont seule
 * l'empreinte SHA-256 est conservée en base.
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';

/** Durée de validité d'une demande d'appairage (le code affiché par le jeu). */
export const PAIRING_TTL_MS = 10 * 60 * 1000;
/** Durée de validité d'un jeton d'appareil (une séance d'atelier). */
export const DEVICE_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
/** Durée de validité du jeton d'envoi d'une partie (envoi différé après une coupure réseau). */
export const UPLOAD_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Durée de validité d'un ticket de place (QR code affiché par le jeu pour un joueur). */
export const TICKET_TTL_MS = 10 * 60 * 1000;
/** Intervalle conseillé au jeu entre deux demandes de jeton pendant l'appairage, en secondes. */
export const PAIRING_POLL_SECONDS = 2;

/** Caractères des codes affichés : sans 0, 1, I, O pour éviter les confusions à l'écran. */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Secret aléatoire de 256 bits, en base64url (43 caractères). */
export function newSecret(): string {
  return randomBytes(32).toString('base64url');
}

/** Empreinte conservée en base à la place du secret. */
export function secretHash(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

/** Code aléatoire (tirage cryptographique) de `length` caractères. */
export function newCode(length: number): string {
  return Array.from({ length }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
}

/** Code d'appairage affiché par le jeu (8 caractères, présenté « ABCD-EFGH »). */
export function newUserCode(): string {
  return newCode(8);
}

/** Code saisi par l'animateur : tirets, espaces et minuscules tolérés. `null` s'il est mal formé. */
export function normalizeUserCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code) ? code : null;
}

/** Présentation d'un code d'appairage : « ABCD-EFGH ». */
export function formatUserCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** Jeton d'un en-tête `Authorization: Bearer <jeton>` ; `null` s'il est absent ou mal formé. */
export function bearerToken(header: string | null): string | null {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(header?.trim() ?? '');
  return match ? match[1] : null;
}

export type DeviceRow = {
  pairing_expires_at: string;
  approved_at: string | null;
  token_hash: string | null;
  expires_at: string | null;
  revoked_at: string | null;
};

/**
 * Où en est l'appairage, vu du jeu qui présente son secret d'appairage :
 *  - `pending` : en attente de l'animateur ;
 *  - `approved` : approuvé, le jeton peut être délivré (une seule fois) ;
 *  - `issued` : jeton déjà délivré (un second échange est refusé) ;
 *  - `expired` / `revoked` : terminé.
 */
export function pairingStatus(row: DeviceRow, now: number): 'pending' | 'approved' | 'issued' | 'expired' | 'revoked' {
  if (row.revoked_at) return 'revoked';
  if (row.token_hash) return 'issued';
  if (Date.parse(row.pairing_expires_at) <= now) return 'expired';
  return row.approved_at ? 'approved' : 'pending';
}

/** Le jeton d'appareil est-il utilisable ? (délivré, non révoqué, non expiré) */
export function tokenUsable(row: DeviceRow, now: number): boolean {
  return !!row.token_hash && !row.revoked_at && !!row.expires_at && Date.parse(row.expires_at) > now;
}

/** L'animateur peut-il approuver ce code ? (en attente et non expiré) */
export function canApprove(row: DeviceRow, now: number): boolean {
  return pairingStatus(row, now) === 'pending';
}
