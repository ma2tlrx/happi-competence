/**
 * Adresse publique du site, derrière un serveur frontal (Apache + Passenger chez LWS, Vercel…).
 *
 * Derrière un frontal qui termine le HTTPS, l'application voit souvent une adresse interne (`http://…` ou
 * un autre nom d'hôte) : `request.nextUrl.origin` n'est alors pas celle que le navigateur a utilisée. Comparer
 * l'en-tête `Origin` à cette valeur refusait à tort des requêtes légitimes (déconnexion, par exemple), et les
 * redirections partaient vers la mauvaise adresse.
 *
 * Règles :
 *  - l'adresse de référence est NEXT_PUBLIC_SITE_URL quand elle est définie, sinon celle des en-têtes du frontal ;
 *  - une requête est « du site » si l'hôte de son en-tête `Origin` est celui du site ou de l'en-tête d'hôte reçu.
 */
type Env = Record<string, string | undefined>;

function hostOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

const first = (value: string | null) => value?.split(',')[0]?.trim().toLowerCase() || null;

/** Adresse publique (avec le protocole), sans barre finale. */
export function publicOrigin(headers: Headers, fallback: string, env: Env = process.env): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const host = first(headers.get('x-forwarded-host')) ?? first(headers.get('host'));
  if (!host) return fallback;
  const proto = first(headers.get('x-forwarded-proto')) ?? (new URL(fallback).protocol.replace(':', '') || 'https');
  return `${proto}://${host}`;
}

/** La requête vient-elle du site lui-même ? Sans en-tête `Origin` (navigation classique), on l'accepte : voir les gardes. */
export function isSameSiteRequest(headers: Headers, env: Env = process.env): boolean {
  const origin = headers.get('origin');
  if (!origin) return true;
  const originHost = hostOf(origin);
  if (!originHost) return false;
  const allowed = new Set<string>();
  const configured = hostOf(env.NEXT_PUBLIC_SITE_URL?.trim());
  if (configured) allowed.add(configured);
  const forwarded = first(headers.get('x-forwarded-host'));
  const host = first(headers.get('host'));
  if (forwarded) allowed.add(forwarded);
  if (host) allowed.add(host);
  return allowed.has(originHost);
}
