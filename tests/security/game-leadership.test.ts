/**
 * Jeu HAPPI Leadership, lot 1 (postes appairés, parties) : aucun accès client aux postes (empreintes de jetons),
 * parties lisibles par leur animateur et l'administrateur seulement, aucune écriture côté client, contraintes de
 * forme, purge réservée au serveur, journal d'activité sans secret.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { newCode, newSecret, newUserCode, secretHash } from '@/lib/jeux/leadership/pairing';

import { anonymous, createFixtures, destroyFixtures, service, signIn, type Client, type Fixtures } from './fixtures';

let f: Fixtures;
let trainerA: Client;
let trainerB: Client;
let participant: Client;
let organisme: Client;
let admin: Client;
let deviceId: string;
let gameId: string;

const soon = (ms: number) => new Date(Date.now() + ms).toISOString();

beforeAll(async () => {
  f = await createFixtures();
  trainerA = f.clients.trainerA;
  trainerB = f.clients.trainerB;
  participant = await signIn(f.accounts.participantA.email);
  organisme = await signIn(f.accounts.memberA.email);
  await service.from('profiles').update({ role: 'admin' }).eq('id', f.accounts.memberB.id);
  admin = await signIn(f.accounts.memberB.email);

  const device = await service
    .from('game_leadership_devices')
    .insert({
      user_code: newUserCode(),
      device_code_hash: secretHash(newSecret()),
      pairing_expires_at: soon(600_000),
      owner_id: f.accounts.trainerA.id,
      approved_at: new Date().toISOString(),
      token_hash: secretHash(newSecret()),
      token_issued_at: new Date().toISOString(),
      expires_at: soon(3_600_000),
    })
    .select('id')
    .single();
  expect(device.error).toBeNull();
  deviceId = device.data!.id;
  const game = await service
    .from('game_leadership_games')
    .insert({ owner_id: f.accounts.trainerA.id, device_id: deviceId, code: newCode(6), scenario_id: 'atelier-standard', scenario_version: '1.0', game_version: '0.1.0' })
    .select('id')
    .single();
  expect(game.error).toBeNull();
  gameId = game.data!.id;
});

afterAll(async () => {
  if (gameId) await service.from('game_leadership_games').delete().eq('id', gameId);
  if (deviceId) await service.from('game_leadership_devices').delete().eq('id', deviceId);
  await destroyFixtures(f);
});

describe('postes appairés', () => {
  it('ne sont lisibles par aucun compte, pas même leur animateur ni l’administrateur', async () => {
    for (const [name, client] of [['animateur', trainerA], ['administrateur', admin], ['participant', participant], ['anonyme', anonymous()]] as const) {
      const read = await client.from('game_leadership_devices').select('id, token_hash');
      expect(read.error !== null || (read.data ?? []).length === 0, name).toBe(true);
    }
  });

  it('ne peuvent être ni créés ni modifiés côté client', async () => {
    const insert = await trainerA.from('game_leadership_devices').insert({ user_code: newUserCode(), device_code_hash: secretHash(newSecret()), pairing_expires_at: soon(60_000) });
    expect(insert.error).not.toBeNull();
    const update = await trainerB.from('game_leadership_devices').update({ owner_id: f.accounts.trainerB.id }).eq('id', deviceId).select('id');
    expect(update.error !== null || (update.data ?? []).length === 0).toBe(true);
  });

  it('refusent un jeton sans approbation et un code au mauvais format', async () => {
    const noApproval = await service.from('game_leadership_devices').insert({
      user_code: newUserCode(),
      device_code_hash: secretHash(newSecret()),
      pairing_expires_at: soon(60_000),
      token_hash: secretHash(newSecret()),
      token_issued_at: new Date().toISOString(),
      expires_at: soon(60_000),
    });
    expect(noApproval.error?.code).toBe('23514');
    const badCode = await service.from('game_leadership_devices').insert({ user_code: 'ABCD-EF23', device_code_hash: secretHash(newSecret()), pairing_expires_at: soon(60_000) });
    expect(badCode.error?.code).toBe('23514');
  });

  it('journalisent l’approbation sans secret ni empreinte', async () => {
    const { data } = await service.from('audit_logs').select('action, metadata').eq('entity_id', deviceId);
    const actions = (data ?? []).map((row) => row.action);
    expect(actions).toContain('game_leadership.device_approved');
    expect(JSON.stringify(data)).not.toMatch(/[0-9a-f]{64}/);
  });
});

describe('parties', () => {
  it('sont lisibles par leur animateur et l’administrateur seulement', async () => {
    expect(((await trainerA.from('game_leadership_games').select('id').eq('id', gameId)).data ?? []).length).toBe(1);
    expect(((await admin.from('game_leadership_games').select('id').eq('id', gameId)).data ?? []).length).toBe(1);
    for (const [name, client] of [['autre formateur', trainerB], ['participant', participant], ['organisme', organisme], ['anonyme', anonymous()]] as const) {
      const read = await client.from('game_leadership_games').select('id').eq('id', gameId);
      expect(read.error !== null || (read.data ?? []).length === 0, name).toBe(true);
    }
  });

  it('ne peuvent être ni créées, ni modifiées, ni supprimées côté client', async () => {
    for (const [name, client] of [['animateur', trainerA], ['administrateur', admin]] as const) {
      const insert = await client.from('game_leadership_games').insert({ owner_id: f.accounts.trainerA.id, code: newCode(6), scenario_id: 'atelier', scenario_version: '1', game_version: '1' });
      expect(insert.error, `${name} insert`).not.toBeNull();
      const update = await client.from('game_leadership_games').update({ status: 'cancelled' }).eq('id', gameId).select('id');
      expect(update.error !== null || (update.data ?? []).length === 0, `${name} update`).toBe(true);
      const remove = await client.from('game_leadership_games').delete().eq('id', gameId).select('id');
      expect(remove.error !== null || (remove.data ?? []).length === 0, `${name} delete`).toBe(true);
    }
  });
});

describe('purge des postes', () => {
  it('est réservée au serveur', async () => {
    expect((await trainerA.rpc('purge_expired_leadership_devices')).error).not.toBeNull();
    expect((await service.rpc('purge_expired_leadership_devices')).error).toBeNull();
  });
});
