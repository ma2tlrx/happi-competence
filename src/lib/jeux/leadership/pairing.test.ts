import { describe, expect, it } from 'vitest';

import {
  bearerToken,
  canApprove,
  formatUserCode,
  newCode,
  newSecret,
  newUserCode,
  normalizeUserCode,
  pairingStatus,
  secretHash,
  tokenUsable,
  type DeviceRow,
} from './pairing';
import { approveSchema, createGameSchema, tokenSchema } from './schemas';

const NOW = Date.parse('2026-12-11T10:00:00Z');
const later = (ms: number) => new Date(NOW + ms).toISOString();
const pending: DeviceRow = { pairing_expires_at: later(60_000), approved_at: null, token_hash: null, expires_at: null, revoked_at: null };

describe('secrets et codes', () => {
  it('produit des secrets de 256 bits différents, jamais conservés en clair', () => {
    const a = newSecret();
    const b = newSecret();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(secretHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(secretHash(a)).toBe(secretHash(a));
    expect(secretHash(a)).not.toBe(secretHash(b));
  });

  it('produit des codes sans caractère ambigu, au format attendu par la base', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(newUserCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      expect(newCode(6)).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    }
  });

  it('tolère tirets, espaces et minuscules dans le code saisi, refuse le reste', () => {
    expect(normalizeUserCode(' abcd-ef23 ')).toBe('ABCDEF23');
    expect(formatUserCode('ABCDEF23')).toBe('ABCD-EF23');
    expect(normalizeUserCode('ABCD-EF2')).toBeNull();
    expect(normalizeUserCode('ABCD-EF20')).toBeNull(); // 0 exclu
    expect(normalizeUserCode('ABCD-EFI3')).toBeNull(); // I exclu
  });

  it("ne lit qu'un jeton Bearer bien formé", () => {
    const token = newSecret();
    expect(bearerToken(`Bearer ${token}`)).toBe(token);
    expect(bearerToken(`bearer ${token}`)).toBeNull();
    expect(bearerToken(`Bearer ${token}x`)).toBeNull();
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken('Basic abc')).toBeNull();
  });
});

describe("état d'un poste", () => {
  it('suit le cycle en attente → approuvé → jeton délivré', () => {
    expect(pairingStatus(pending, NOW)).toBe('pending');
    expect(canApprove(pending, NOW)).toBe(true);
    const approved = { ...pending, approved_at: later(0) };
    expect(pairingStatus(approved, NOW)).toBe('approved');
    expect(canApprove(approved, NOW)).toBe(false);
    const issued = { ...approved, token_hash: 'a'.repeat(64), expires_at: later(3_600_000) };
    expect(pairingStatus(issued, NOW)).toBe('issued');
    expect(tokenUsable(issued, NOW)).toBe(true);
  });

  it('refuse une demande expirée, un poste révoqué ou un jeton expiré', () => {
    const expired = { ...pending, pairing_expires_at: later(-1) };
    expect(pairingStatus(expired, NOW)).toBe('expired');
    expect(canApprove(expired, NOW)).toBe(false);
    const issued = { ...pending, approved_at: later(0), token_hash: 'a'.repeat(64), expires_at: later(3_600_000) };
    expect(tokenUsable({ ...issued, revoked_at: later(0) }, NOW)).toBe(false);
    expect(pairingStatus({ ...issued, revoked_at: later(0) }, NOW)).toBe('revoked');
    expect(tokenUsable({ ...issued, expires_at: later(0) }, NOW)).toBe(false);
    expect(tokenUsable(pending, NOW)).toBe(false);
  });
});

describe('corps de requête', () => {
  it("valide le code d'appairage et le secret", () => {
    expect(approveSchema.safeParse({ userCode: 'abcd-ef23' }).data).toEqual({ userCode: 'ABCDEF23' });
    expect(approveSchema.safeParse({ userCode: 'xx' }).success).toBe(false);
    expect(tokenSchema.safeParse({ deviceCode: newSecret() }).success).toBe(true);
    expect(tokenSchema.safeParse({ deviceCode: 'court' }).success).toBe(false);
  });

  it("n'accepte que le scénario et les versions pour créer une partie", () => {
    const ok = createGameSchema.safeParse({ scenarioId: 'atelier-standard', scenarioVersion: '1.0', gameVersion: '0.1.0', ownerId: 'x' });
    expect(ok.success).toBe(true);
    expect(ok.data).toEqual({ scenarioId: 'atelier-standard', scenarioVersion: '1.0', gameVersion: '0.1.0' });
    expect(createGameSchema.safeParse({ scenarioId: 'Atelier standard', scenarioVersion: '1.0', gameVersion: '0.1.0' }).success).toBe(false);
    expect(createGameSchema.safeParse({ scenarioId: 'atelier', scenarioVersion: '1.0' }).success).toBe(false);
  });
});
