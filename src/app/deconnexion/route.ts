import { NextResponse, type NextRequest } from 'next/server';

import { isSameSiteRequest, publicOrigin } from '@/lib/security/public-origin';
import { createClient } from '@/lib/supabase/server';

/**
 * Déconnexion par formulaire (POST uniquement, pour éviter les déconnexions par simple lien).
 * Une requête venue d'un autre site est ignorée : un tiers ne peut pas déconnecter l'utilisateur.
 */
export async function POST(request: NextRequest) {
  // Derrière le serveur frontal (HTTPS terminé en amont), `nextUrl.origin` n'est pas l'adresse du navigateur : voir public-origin.ts.
  if (!isSameSiteRequest(request.headers)) {
    return NextResponse.json({ error: 'Requête refusée.' }, { status: 403 });
  }
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL('/', publicOrigin(request.headers, request.nextUrl.origin)), { status: 303 });
}
