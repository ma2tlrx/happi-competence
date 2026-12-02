import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

import { MFA_CHALLENGE_PATH } from '@/lib/auth/mfa';
import { buildCsp, createNonce } from '@/lib/security/csp';

/** Préfixes réservés aux utilisateurs connectés. Le contrôle du rôle est fait côté serveur, dans les layouts. */
/** Dernier espace visité (cookie d'aide à l'affichage, sans effet sur les droits). */
const SPACE_COOKIE = 'happi_space';
const SPACE_PREFIXES = ['participant', 'formateur', 'organisme', 'admin'] as const;
const PROTECTED_PREFIXES = ['/jouer', '/bienvenue', '/passeport-numerique/app', '/participant', '/organisme', '/formateur', '/admin', '/compte', '/notifications', '/jeux', '/api/exports'];
/** Pages publiques dont l'adresse porte un jeton (vérification d'un passeport partagé, d'un badge). */
const TOKEN_PREFIXES = ['/verifier', '/badges/verifier'];

/** Ni cache partagé, ni en-tête Referer : le jeton ne doit pas sortir de la page. */
function protectToken(response: NextResponse) {
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return response;
}

/**
 * Politique de sécurité du contenu à nonce (une valeur neuve par requête) sur les pages.
 * Next.js lit le nonce dans l'en-tête Content-Security-Policy de la requête et l'applique à
 * ses propres scripts. Les routes /api gardent la CSP fixe de next.config.ts.
 */
export async function proxy(request: NextRequest) {
  // Routes /api, et application du Passeport Numérique : leur propre politique de sécurité est posée par la route.
  if (request.nextUrl.pathname.startsWith('/api/') || request.nextUrl.pathname === '/passeport-numerique/app') return guard(request, () => NextResponse.next({ request }));
  const nonce = createNonce();
  const csp = buildCsp({ nonce, isDev: process.env.NODE_ENV === 'development', supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL });
  // Les en-têtes sont recopiés au moment de l'appel : ils incluent les cookies de session rafraîchis.
  const next = () => {
    const headers = new Headers(request.headers);
    headers.set('x-nonce', nonce);
    headers.set('Content-Security-Policy', csp);
    return NextResponse.next({ request: { headers } });
  };
  const response = await guard(request, next);
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

/**
 * Rafraîchit la session Supabase à chaque requête et renvoie les visiteurs non
 * connectés vers la page de connexion. Ce filtre est une première barrière :
 * l'autorisation réelle repose sur les contrôles serveur et sur RLS.
 */
async function guard(request: NextRequest, next: () => NextResponse) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return next();

  const { pathname } = request.nextUrl;
  // Route publique : aucune session à exiger ni à rafraîchir (la page n'utilise pas la session).
  if (TOKEN_PREFIXES.some((prefix) => pathname.startsWith(`${prefix}/`))) return protectToken(next());
  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  // Visiteur sans session sur une page publique : rien à vérifier ni à rafraîchir (aucun appel réseau).
  const hasSession = request.cookies.getAll().some((cookie) => cookie.name.startsWith('sb-') && cookie.name.includes('-auth-token'));
  if (!isProtected && !hasSession) return next();

  let response = next();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = next();
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // getClaims() vérifie la signature du jeton LOCALEMENT (clés asymétriques publiées par Supabase) et rafraîchit la session
  // si elle a expiré. Il ne rappelle le serveur d'authentification que si le projet signe encore ses jetons avec l'ancien
  // secret partagé. Avant, getUser() faisait un aller-retour réseau à CHAQUE requête : avec plusieurs personnes connectées
  // (et les écrans de jeu qui se mettent à jour toutes les 2 secondes), ces appels s'additionnaient.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims?.sub ? claimsData.claims : null;

  if (isProtected && !claims) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/connexion';
    loginUrl.search = '';
    loginUrl.searchParams.set('suite', `${pathname}${request.nextUrl.search}`);
    const redirect = NextResponse.redirect(loginUrl);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  // Double authentification : un compte qui a un facteur vérifié doit saisir son code (session aal2) avant d'accéder à une
  // page privée ou à un export. Le niveau vient du jeton vérifié ; les facteurs, de la session (lecture locale, sans réseau).
  if (isProtected && claims && claims.aal !== 'aal2') {
    const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assurance?.nextLevel === 'aal2' && assurance.currentLevel !== 'aal2') {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Double authentification requise.' }, { status: 401 });
      }
      const challengeUrl = request.nextUrl.clone();
      challengeUrl.pathname = MFA_CHALLENGE_PATH;
      challengeUrl.search = '';
      challengeUrl.searchParams.set('suite', `${pathname}${request.nextUrl.search}`);
      const redirect = NextResponse.redirect(challengeUrl);
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      return redirect;
    }
  }

  if (isProtected) {
    // Les pages privées ne doivent jamais être mises en cache par un intermédiaire.
    response.headers.set('Cache-Control', 'private, no-store');
  }
  // Espace dans lequel la personne se trouve : un administrateur qui consulte l'espace formateur garde ce menu
  // en ouvrant une page commune (« Jeux ») au lieu d'être ramené dans l'espace administrateur.
  const space = SPACE_PREFIXES.find((prefix) => pathname === `/${prefix}` || pathname.startsWith(`/${prefix}/`));
  if (space && request.cookies.get(SPACE_COOKIE)?.value !== space) {
    response.cookies.set(SPACE_COOKIE, space, { path: '/', sameSite: 'lax', httpOnly: true, secure: process.env.NODE_ENV === 'production' });
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)'],
};
