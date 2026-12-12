/**
 * Jeu HAPPI Leadership : aucun accès client aux postes (empreintes de jetons) ni aux places (lien joueur → personne),
 * parties et événements lisibles par leur animateur et l'administrateur, indicateurs et relevés par les formateurs
 * du participant (jamais le participant ni l'organisme), aucune écriture côté client, contraintes de forme, purges
 * réservées au serveur, journal sans secret, et aucun module hors liste blanche (bilan, passeport…) ne lit ces tables.
 */
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { exportLeadership } from '@/lib/jeux/leadership/export';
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

  // Parcours réel : demande en attente, approbation par l'animateur, puis jeton délivré.
  const device = await service
    .from('game_leadership_devices')
    .insert({ user_code: newUserCode(), device_code_hash: secretHash(newSecret()), pairing_expires_at: soon(600_000) })
    .select('id')
    .single();
  expect(device.error).toBeNull();
  deviceId = device.data!.id;
  const approved = await service
    .from('game_leadership_devices')
    .update({ owner_id: f.accounts.trainerA.id, approved_at: new Date().toISOString() })
    .eq('id', deviceId);
  expect(approved.error).toBeNull();
  const issued = await service
    .from('game_leadership_devices')
    .update({ token_hash: secretHash(newSecret()), token_issued_at: new Date().toISOString(), expires_at: soon(3_600_000) })
    .eq('id', deviceId);
  expect(issued.error).toBeNull();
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

describe('places, événements, indicateurs et relevés', () => {
  const playerRef = randomUUID();

  beforeAll(async () => {
    const player = await service.from('game_leadership_players').insert({
      game_id: gameId,
      slot: 1,
      player_ref: playerRef,
      ticket_expires_at: soon(600_000),
      claimed_at: new Date().toISOString(),
      kind: 'participant',
      user_id: f.accounts.participantA.id,
      participant_id: f.participantA,
      nickname: 'Sam',
    });
    expect(player.error).toBeNull();
    const event = await service.from('game_leadership_events').insert({
      event_id: randomUUID(), game_id: gameId, round_index: 0, sequence: 0, event_type: 'ROUND_STARTED', player_ref: '', game_time: 0, payload: { event_type: 'ROUND_STARTED' },
    });
    expect(event.error).toBeNull();
    const result = await service.from('game_leadership_results').insert({
      game_id: gameId, round_index: 0, leader_ref: playerRef, participant_id: f.participantA, kpi_version: 'kpi-0.7', round_quality: 'ok', event_count: 1, report: { kpis: [] },
    });
    expect(result.error).toBeNull();
    const observation = await service.from('game_leadership_observations').insert({
      observation_id: randomUUID(), game_id: gameId, round_index: 0, player_ref: playerRef, participant_id: f.participantA, recorded_by: f.accounts.trainerA.id,
      role: 'leader', criterion: 'stays_calm', level: 'often', comment: 'Note libre', observed_at: new Date().toISOString(),
    });
    expect(observation.error).toBeNull();
  });

  it('les places (lien vers la personne) ne sont lisibles par aucun compte', async () => {
    for (const [name, client] of [['animateur', trainerA], ['administrateur', admin], ['participant', participant]] as const) {
      const read = await client.from('game_leadership_players').select('participant_id').eq('game_id', gameId);
      expect(read.error !== null || (read.data ?? []).length === 0, name).toBe(true);
    }
  });

  it('les événements : animateur de la partie et administrateur seulement', async () => {
    expect(((await trainerA.from('game_leadership_events').select('event_id').eq('game_id', gameId)).data ?? []).length).toBe(1);
    expect(((await admin.from('game_leadership_events').select('event_id').eq('game_id', gameId)).data ?? []).length).toBe(1);
    for (const [name, client] of [['autre formateur', trainerB], ['participant', participant], ['organisme', organisme]] as const) {
      expect(((await client.from('game_leadership_events').select('event_id').eq('game_id', gameId)).data ?? []).length, name).toBe(0);
    }
  });

  it('indicateurs et relevés : formateurs du participant et administrateur, jamais le participant ni l’organisme', async () => {
    for (const table of ['game_leadership_results', 'game_leadership_observations'] as const) {
      expect(((await trainerA.from(table).select('participant_id').eq('participant_id', f.participantA)).data ?? []).length, table).toBe(1);
      expect(((await admin.from(table).select('participant_id').eq('participant_id', f.participantA)).data ?? []).length, table).toBe(1);
      for (const [name, client] of [['autre formateur', trainerB], ['participant', participant], ['organisme', organisme], ['anonyme', anonymous()]] as const) {
        const read = await client.from(table).select('participant_id').eq('participant_id', f.participantA);
        expect(read.error !== null || (read.data ?? []).length === 0, `${table} ${name}`).toBe(true);
      }
    }
  });

  it('aucune écriture côté client', async () => {
    for (const table of ['game_leadership_events', 'game_leadership_results', 'game_leadership_observations', 'game_leadership_players'] as const) {
      const remove = await trainerA.from(table).delete().eq('game_id', gameId).select('game_id');
      expect(remove.error !== null || (remove.data ?? []).length === 0, table).toBe(true);
    }
  });

  it('un même participant ne prend pas deux places actives d’une partie', async () => {
    const twice = await service.from('game_leadership_players').insert({
      game_id: gameId, slot: 2, ticket_expires_at: soon(600_000), claimed_at: new Date().toISOString(), kind: 'participant',
      user_id: f.accounts.participantA.id, participant_id: f.participantA, nickname: 'Sam',
    });
    expect(twice.error?.code).toBe('23505');
  });

  it('export « Mes données » : ses places, ses actions (autres joueurs masqués), ses indicateurs et relevés, rien d’autre', async () => {
    const mate = randomUUID();
    const own = await service.from('game_leadership_events').insert([
      { event_id: randomUUID(), game_id: gameId, round_index: 0, sequence: 1, event_type: 'TASK_ASSIGNED', player_ref: playerRef, game_time: 3,
        payload: { event_type: 'TASK_ASSIGNED', player_id: playerRef, target_player_id: mate, task_id: 'steak' } },
      { event_id: randomUUID(), game_id: gameId, round_index: 0, sequence: 2, event_type: 'ITEM_PICKED', player_ref: mate, game_time: 4,
        payload: { event_type: 'ITEM_PICKED', player_id: mate } },
    ]);
    expect(own.error).toBeNull();

    const mine = await exportLeadership(service, f.participantA);
    expect(mine.places).toHaveLength(1);
    expect(mine.places[0]).toMatchObject({ partie: gameId, place: 1, pseudo: 'Sam', nature: 'participant' });
    expect(mine.actions).toHaveLength(1);
    expect(mine.actions[0]).toMatchObject({ event_type: 'TASK_ASSIGNED', payload: { player_id: playerRef, target_player_id: 'autre-joueur', task_id: 'steak' } });
    expect(mine.indicateurs_manches_chef).toHaveLength(1);
    expect(mine.releves_animateur).toEqual([expect.objectContaining({ critere: 'stays_calm', niveau: 'often', commentaire: 'Note libre' })]);
    const text = JSON.stringify(mine);
    expect(text).not.toContain(mate);
    expect(text).not.toContain(f.accounts.trainerA.id);
    expect(text).not.toMatch(/ticket_hash|token_hash|recorded_by/);

    const other = await exportLeadership(service, f.participantB);
    expect(other).toEqual({ places: [], actions: [], indicateurs_manches_chef: [], releves_animateur: [] });
  });
});

describe('purges', () => {
  it('est réservée au serveur', async () => {
    expect((await trainerA.rpc('purge_expired_leadership_devices')).error).not.toBeNull();
    expect((await service.rpc('purge_expired_leadership_devices')).error).toBeNull();
    expect((await trainerA.rpc('purge_old_game_leadership')).error).not.toBeNull();
  });

  it('supprime les parties de plus de 24 mois avec leurs places, et garde les récentes', async () => {
    const old = await service
      .from('game_leadership_games')
      .insert({
        owner_id: f.accounts.trainerA.id, code: newCode(6), scenario_id: 'atelier-standard', scenario_version: '1.0', game_version: '0.1.0',
        created_at: new Date(Date.now() - 25 * 30 * 24 * 3_600_000).toISOString(),
      })
      .select('id')
      .single();
    expect(old.error).toBeNull();
    const oldId = old.data!.id;
    const seat = await service.from('game_leadership_players').insert({
      game_id: oldId, slot: 1, ticket_expires_at: soon(600_000), claimed_at: new Date().toISOString(), kind: 'participant',
      user_id: f.accounts.participantA.id, participant_id: f.participantA, nickname: 'Ancien',
    });
    expect(seat.error).toBeNull();

    expect((await service.rpc('purge_old_game_leadership', { p_retention: '7 days' })).error?.code).toBe('22023');
    const purged = await service.rpc('purge_old_game_leadership');
    expect(purged.error).toBeNull();
    expect(purged.data).toBeGreaterThanOrEqual(1);
    expect(((await service.from('game_leadership_games').select('id').eq('id', oldId)).data ?? []).length).toBe(0);
    expect(((await service.from('game_leadership_players').select('id').eq('game_id', oldId)).data ?? []).length).toBe(0);
    expect(((await service.from('game_leadership_games').select('id').eq('id', gameId)).data ?? []).length).toBe(1);
  });
});

describe('hors bilan, passeport, CV, impact et exports financeurs', () => {
  const ALLOWED = [
    'src/lib/jeux/leadership/',
    'src/components/jeux/leadership/',
    'src/app/api/jeux/leadership/',
    'src/lib/supabase/database.types.ts',
    'src/lib/audit-labels.ts',
    'src/lib/security/rate-limit-core.ts', // nom de la limite de débit, pas une table
  ];

  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full, out);
      else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(full);
    }
    return out;
  }

  it('aucun fichier hors liste blanche ne lit les tables game_leadership_*', () => {
    const root = process.cwd();
    const offenders = walk(join(root, 'src'))
      .map((file) => relative(root, file).split(sep).join('/'))
      .filter((file) => !/\.test\.tsx?$/.test(file))
      .filter((file) => readFileSync(join(root, file), 'utf8').includes('game_leadership_'))
      .filter((file) => !ALLOWED.some((allowed) => file.startsWith(allowed)));
    expect(offenders).toEqual([]);
  });
});
