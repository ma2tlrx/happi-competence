/**
 * Parcours complet du jeu HAPPI Leadership, par HTTP contre l'application lancée (pile locale) : appairage du poste,
 * partie, place prise par un participant connecté, envoi des données, clôture, désappairage. Ne s'exécute que si
 * HAPPI_E2E_BASE_URL est défini (ex. http://localhost:3000) : sans serveur, il est ignoré.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Session } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createFixtures, destroyFixtures, env, service, signIn, type Fixtures } from './fixtures';

const BASE = process.env.HAPPI_E2E_BASE_URL;
/** Dossiers de sessions réellement enregistrées par le jeu (séparés par « ; »), envoyés tels quels. Facultatif. */
const SESSION_DIRS = (process.env.HAPPI_E2E_SESSION_DIRS ?? '').split(';').filter(Boolean);
const API = '/api/jeux/leadership';

/** Cookies de session, au format de @supabase/ssr (« base64- » + JSON, découpé au-delà de 3180 caractères). */
function sessionCookie(session: Session): string {
  const name = `sb-${new URL(env.url).hostname.split('.')[0]}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
  if (value.length <= 3180) return `${name}=${value}`;
  const chunks: string[] = [];
  for (let i = 0; i * 3180 < value.length; i += 1) chunks.push(`${name}.${i}=${value.slice(i * 3180, (i + 1) * 3180)}`);
  return chunks.join('; ');
}

async function call(method: string, path: string, options: { body?: unknown; bearer?: string; cookie?: string } = {}) {
  const headers: Record<string, string> = { origin: BASE! };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
  if (options.cookie) headers.cookie = options.cookie;
  const response = await fetch(BASE + path, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body), redirect: 'manual' });
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: response.status, json };
}

describe.skipIf(!BASE)('HAPPI Leadership : parcours complet par HTTP', () => {
  let f: Fixtures;
  let trainerCookie: string;
  let participantCookie: string;
  let deviceToken = '';
  let gameId = '';
  let uploadToken = '';
  let playerRef = '';
  const deviceIds: string[] = [];
  let eventCount = 3;

  beforeAll(async () => {
    f = await createFixtures();
    const trainer = await signIn(f.accounts.trainerA.email);
    const participant = await signIn(f.accounts.participantA.email);
    trainerCookie = sessionCookie((await trainer.auth.getSession()).data.session!);
    participantCookie = sessionCookie((await participant.auth.getSession()).data.session!);
  });

  afterAll(async () => {
    if (gameId) await service.from('game_leadership_games').delete().eq('id', gameId);
    if (deviceIds.length) await service.from('game_leadership_devices').delete().in('id', deviceIds);
    await destroyFixtures(f);
  });

  it('appaire le poste : demande, attente, approbation par l’animateur, jeton délivré une seule fois', async () => {
    const start = await call('POST', `${API}/devices`, { body: {} });
    expect(start.status).toBe(201);
    const deviceCode = start.json.deviceCode as string;
    const userCode = start.json.userCode as string;
    expect(userCode).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(start.json.verificationUrl).toBe(`${BASE}/jeux/leadership/appairer?code=${userCode}`);
    const { data: row } = await service.from('game_leadership_devices').select('id, device_code_hash').eq('user_code', userCode.replace('-', '')).single();
    deviceIds.push(row!.id);
    expect(row!.device_code_hash).not.toContain(deviceCode);

    expect((await call('POST', `${API}/devices/token`, { body: { deviceCode } })).status).toBe(202);
    expect((await call('POST', `${API}/devices/approve`, { body: { userCode } })).status).toBe(401);
    expect((await call('POST', `${API}/devices/approve`, { body: { userCode }, cookie: participantCookie })).status).toBe(403);
    expect((await call('POST', `${API}/devices/approve`, { body: { userCode }, cookie: trainerCookie })).status).toBe(200);
    expect((await call('POST', `${API}/devices/approve`, { body: { userCode }, cookie: trainerCookie })).status).toBe(404);

    const token = await call('POST', `${API}/devices/token`, { body: { deviceCode } });
    expect(token.status).toBe(200);
    deviceToken = token.json.token as string;
    expect(deviceToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await call('POST', `${API}/devices/token`, { body: { deviceCode } })).status).toBe(410);
  });

  it('crée une partie au nom de l’animateur, jamais sans jeton', async () => {
    expect((await call('POST', `${API}/games`, { body: { scenarioId: 'atelier', scenarioVersion: '1', gameVersion: '0.1.0' } })).status).toBe(401);
    const game = await call('POST', `${API}/games`, { bearer: deviceToken, body: { scenarioId: 'atelier', scenarioVersion: '1', gameVersion: '0.1.0', ownerId: f.accounts.trainerB.id } });
    expect(game.status).toBe(201);
    gameId = game.json.gameId as string;
    uploadToken = game.json.uploadToken as string;
    const { data } = await service.from('game_leadership_games').select('owner_id').eq('id', gameId).single();
    expect(data!.owner_id).toBe(f.accounts.trainerA.id);
  });

  it('le participant rejoint sa place par le QR code ; le jeu ne reçoit aucune identité', async () => {
    const ticket = await call('POST', `${API}/games/${gameId}/slots/1/ticket`, { bearer: deviceToken });
    expect(ticket.status).toBe(201);
    expect(ticket.json.joinUrl).toBe(`${BASE}/jouer/leadership?t=${ticket.json.ticket}`);
    const waiting = await call('GET', `${API}/games/${gameId}/slots`, { bearer: deviceToken });
    expect(waiting.json.slots).toEqual([{ slot: 1, status: 'waiting', playerRef: null, nickname: null, kind: null }]);

    const claim = { ticket: ticket.json.ticket, nickname: 'Sam' };
    expect((await call('POST', `${API}/tickets/claim`, { body: claim })).status).toBe(401);
    expect((await call('POST', `${API}/tickets/claim`, { body: claim, cookie: participantCookie })).status).toBe(200);
    expect((await call('POST', `${API}/tickets/claim`, { body: claim, cookie: participantCookie })).status).toBe(404);

    const slots = await call('GET', `${API}/games/${gameId}/slots`, { bearer: deviceToken });
    const [slot] = slots.json.slots as { playerRef: string; status: string; nickname: string; kind: string }[];
    expect(slot).toMatchObject({ status: 'joined', nickname: 'Sam', kind: 'participant' });
    playerRef = slot.playerRef;
    const body = JSON.stringify(slots.json);
    expect(body).not.toContain(f.participantA);
    expect(body).not.toContain(f.accounts.participantA.email);
    expect(body).not.toContain(f.accounts.participantA.id);
  });

  it('reçoit événements, indicateurs et relevés avec le jeton d’envoi, sans doublon', async () => {
    const events = [0, 1, 2].map((i) => ({
      event_id: randomUUID(), session_id: randomUUID(), sequence: i + 1, round_index: 0, game_time: i, event_type: 'TASK_ASSIGNED',
      player_id: i === 0 ? playerRef : '', actor_kind: 'leader', event_data: { task_id: i },
    }));
    const sent = await call('POST', `${API}/games/${gameId}/events`, { bearer: uploadToken, body: { events } });
    expect(sent.status).toBe(200);
    expect((sent.json.accepted as string[]).sort()).toEqual(events.map((e) => e.event_id).sort());
    expect((await call('POST', `${API}/games/${gameId}/events`, { bearer: uploadToken, body: { events } })).status).toBe(200);
    const { count } = await service.from('game_leadership_events').select('event_id', { count: 'exact', head: true }).eq('game_id', gameId);
    expect(count).toBe(3);

    const report = { round_index: 0, kpi_version: 'kpi-0.7', leader_player_id: playerRef, round_quality: 'ok', event_count: 3, kpis: [{ code: 'C3', label: 'Pertinence des décisions', has_value: true, value: 75, unit: '%', confidence: 'medium', status: 'ok' }] };
    expect((await call('PUT', `${API}/games/${gameId}/rounds/0/results`, { bearer: uploadToken, body: { report } })).json).toEqual({ stored: true });
    const guest = { ...report, round_index: 1, leader_player_id: randomUUID() };
    expect((await call('PUT', `${API}/games/${gameId}/rounds/1/results`, { bearer: uploadToken, body: { report: guest } })).json).toEqual({ stored: false });

    const observation = { observation_id: randomUUID(), player_id: playerRef, round_index: 0, role: 'leader', criterion: 'stays_calm', level: 'often', comment: 'Calme', timestamp: new Date().toISOString() };
    expect((await call('POST', `${API}/games/${gameId}/observations`, { bearer: uploadToken, body: { observations: [observation] } })).json).toEqual({ stored: 1 });

    // Le formateur du participant les lit ; un autre jeton ne donne accès à rien.
    const trainer = await signIn(f.accounts.trainerA.email);
    expect(((await trainer.from('game_leadership_results').select('id').eq('participant_id', f.participantA)).data ?? []).length).toBe(1);
    expect((await call('POST', `${API}/games/${gameId}/events`, { bearer: 'x'.repeat(43), body: { events } })).status).toBe(401);
  });

  it.skipIf(SESSION_DIRS.length === 0)('accepte tels quels les fichiers de sessions enregistrées par le jeu', async () => {
    for (const dir of SESSION_DIRS) {
      const logs = readdirSync(dir).filter((name) => /^round-\d+\.jsonl$/.test(name));
      const events = logs.flatMap((name) => readFileSync(join(dir, name), 'utf8').replace(/^\uFEFF/, '').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line) as Record<string, unknown>));
      for (let i = 0; i < events.length; i += 200) {
        const batch = events.slice(i, i + 200);
        const sent = await call('POST', `${API}/games/${gameId}/events`, { bearer: uploadToken, body: { events: batch } });
        expect(sent.status, JSON.stringify(sent.json)).toBe(200);
        expect((sent.json.accepted as string[]).length).toBe(batch.length);
      }
      eventCount += events.length;
      const results = JSON.parse(readFileSync(join(dir, 'results.json'), 'utf8').replace(/^\uFEFF/, '')) as { rounds: { round_index: number }[] };
      for (const report of results.rounds) {
        const put = await call('PUT', `${API}/games/${gameId}/rounds/${report.round_index}/results`, { bearer: uploadToken, body: { report } });
        expect(put.status, JSON.stringify(put.json)).toBe(200);
      }
      if (existsSync(join(dir, 'observations.json'))) {
        const log = JSON.parse(readFileSync(join(dir, 'observations.json'), 'utf8').replace(/^\uFEFF/, '')) as { records: unknown[] };
        if (log.records.length) {
          const sent = await call('POST', `${API}/games/${gameId}/observations`, { bearer: uploadToken, body: { observations: log.records } });
          expect(sent.status, JSON.stringify(sent.json)).toBe(200);
        }
      }
    }
  });

  it('affiche les pages : approbation (animateur), rejoindre (participant), section de la fiche participant', async () => {
    const page = async (path: string, cookie: string) => {
      const response = await fetch(BASE + path, { headers: { cookie }, redirect: 'manual' });
      return { status: response.status, html: await response.text() };
    };
    const pair = await page('/jeux/leadership/appairer?code=ABCD-EF23', trainerCookie);
    expect(pair.status).toBe(200);
    expect(pair.html).toContain('Approuver ce poste');
    expect(pair.html).toContain('ABCD-EF23');
    expect((await page('/jeux/leadership/appairer', participantCookie)).status).toBe(307);
    const join = await page(`/jouer/leadership?t=${'a'.repeat(43)}`, participantCookie);
    expect(join.status).toBe(200);
    expect(join.html).toContain('Rejoindre la partie');
    const file = await page(`/formateur/participants/${f.participantA}`, trainerCookie);
    expect(file.status).toBe(200);
    expect(file.html).toContain('HAPPI Leadership (hors bilan)');
    expect(file.html).toContain('Pertinence des décisions');
  });

  it('clôture la partie, puis le poste désappairé ne peut plus rien faire', async () => {
    const finish = await call('POST', `${API}/games/${gameId}/finish`, { bearer: uploadToken, body: { eventCount } });
    expect(finish.json).toEqual({ received: eventCount, announced: eventCount, complete: true });
    expect((await call('POST', `${API}/games/${gameId}/slots/2/ticket`, { bearer: deviceToken })).status).toBe(409);
    expect((await call('DELETE', `${API}/devices/current`, { bearer: deviceToken })).status).toBe(200);
    expect((await call('POST', `${API}/games`, { bearer: deviceToken, body: { scenarioId: 'atelier', scenarioVersion: '1', gameVersion: '0.1.0' } })).status).toBe(401);
  });
});
