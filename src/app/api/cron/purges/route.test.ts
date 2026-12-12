import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const rpc = vi.fn(async (name: string) => ({ data: name === 'purge_old_game_leadership' ? 3 : 1, error: null }));
vi.mock('@/lib/jeux/http', () => ({ serviceDb: () => ({ rpc }) }));

const { GET } = await import('./route');

const SECRET = 'un-secret-de-test-suffisamment-long';
const call = (authorization?: string) =>
  GET(new Request('http://localhost:3106/api/cron/purges', { headers: authorization ? { authorization } : {} }));

describe('route /api/cron/purges', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('refuse un appel sans le bon secret (401) et ne purge rien', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    expect((await call()).status).toBe(401);
    expect((await call('Bearer mauvais')).status).toBe(401);
    vi.stubEnv('CRON_SECRET', '');
    expect((await call('Bearer ')).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('lance les deux purges du jeu Leadership, durée par défaut (24 mois), et renvoie les comptes', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('purge_old_game_leadership');
    expect(rpc).toHaveBeenCalledWith('purge_expired_leadership_devices');
    expect(await response.json()).toEqual({ ok: true, leadership: { games: 3, devices: 1 } });
  });

  it('signale un échec sans détail de la base (500)', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'relation secrète' } } as never);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain('secrète');
  });
});
