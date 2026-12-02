import { describe, expect, it } from 'vitest';

import { isSameSiteRequest, publicOrigin } from './public-origin';

const h = (init: Record<string, string>) => new Headers(init);

describe('adresse publique du site', () => {
  it('privilégie NEXT_PUBLIC_SITE_URL, sans barre finale', () => {
    expect(publicOrigin(h({ host: 'localhost:3000' }), 'http://localhost:3000', { NEXT_PUBLIC_SITE_URL: 'https://happicompetence.fr/' })).toBe('https://happicompetence.fr');
  });

  it('sinon, reconstitue l’adresse des en-têtes du frontal', () => {
    expect(publicOrigin(h({ host: '127.0.0.1:3203', 'x-forwarded-host': 'exemple.fr', 'x-forwarded-proto': 'https' }), 'http://127.0.0.1:3203', {})).toBe('https://exemple.fr');
    expect(publicOrigin(h({}), 'http://localhost:3000', {})).toBe('http://localhost:3000');
  });
});

describe('requête venue du site', () => {
  const env = { NEXT_PUBLIC_SITE_URL: 'https://happicompetence.fr' };

  it('accepte l’origine du site même quand l’application voit une adresse interne en http', () => {
    // Cas LWS : le navigateur envoie « https://happicompetence.fr », l'application croit être en http sur un autre hôte.
    expect(isSameSiteRequest(h({ origin: 'https://happicompetence.fr', host: '127.0.0.1:3203' }), env)).toBe(true);
    expect(isSameSiteRequest(h({ origin: 'https://exemple.fr', 'x-forwarded-host': 'exemple.fr' }), {})).toBe(true);
    expect(isSameSiteRequest(h({ origin: 'https://exemple.fr', host: 'exemple.fr' }), {})).toBe(true);
  });

  it('refuse un autre site, une origine illisible, ou « null »', () => {
    expect(isSameSiteRequest(h({ origin: 'https://pirate.example', host: 'happicompetence.fr' }), env)).toBe(false);
    expect(isSameSiteRequest(h({ origin: 'pas une adresse', host: 'happicompetence.fr' }), env)).toBe(false);
    expect(isSameSiteRequest(h({ origin: 'null', host: 'happicompetence.fr' }), env)).toBe(false);
  });

  it('accepte une requête sans en-tête Origin (navigation classique)', () => {
    expect(isSameSiteRequest(h({ host: 'happicompetence.fr' }), env)).toBe(true);
  });
});
