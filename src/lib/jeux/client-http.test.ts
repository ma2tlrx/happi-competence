import { afterEach, describe, expect, it, vi } from 'vitest';

import { REQUEST_TIMEOUT_MS, call } from './client-http';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('appels réseau des jeux', () => {
  it('abandonne une requête qui ne répond jamais, au lieu de figer l’écran', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_path: string, init?: RequestInit) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('abandon', 'AbortError')));
      })),
    );
    const pending = call('/api/jeux/dessin/games/x');
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 10);
    await expect(pending).resolves.toEqual({ ok: false, status: 0, error: expect.stringContaining('Connexion impossible') });
  });

  it('renvoie la réponse du serveur quand elle arrive à temps', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ a: 1 }), { status: 200, headers: { 'content-type': 'application/json' } })));
    await expect(call('/x')).resolves.toEqual({ ok: true, data: { a: 1 } });
  });

  it('traduit une erreur du serveur avec son message en français', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Partie introuvable' }), { status: 404 })));
    await expect(call('/x')).resolves.toEqual({ ok: false, status: 404, error: 'Partie introuvable' });
  });
});
