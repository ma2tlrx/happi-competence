import { connection } from 'next/server';

import { viewFor, findPlayerByUser } from '@/lib/jeux/dessin/engine';
import { drawViewerKind, settleDraw } from '@/lib/jeux/dessin/server';
import { error, json, requireViewer, serverError, serviceDb, uuidParam, type Params } from '@/lib/jeux/http';
import { getDrawGame } from '@/lib/jeux/stores';
import { createClient } from '@/lib/supabase/server';

/**
 * État de la partie pour l'écran de CHAQUE rôle : l'animateur (avec les indicateurs), le communicant (avec l'image), les
 * dessinateurs (jamais l'image avant la révélation). Réservé aux comptes qui ont une place dans CETTE partie ou qui
 * l'animent, sinon 401 / 403 / 404. À la fin du temps (plus le délai de grâce), la manche passe à la révélation ici.
 *
 * Cette route est interrogée toutes les 2 secondes par chaque écran : le chemin courant est donc LÉGER (identité lue dans le
 * jeton de session, vérifié localement, puis une seule lecture de la partie). La vérification complète du compte (profil, droits,
 * double authentification) n'est refaite que pour un cas rare (administrateur qui n'est ni propriétaire ni joueur). Toutes les
 * actions (POST) gardent, elles, les contrôles complets.
 */
export async function GET(request: Request, context: Params<'id'>) {
  await connection();
  const id = await uuidParam(context, 'id');
  if (!id) return error('Partie introuvable', 404);
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const sub = claimsData?.claims?.sub;
    if (!sub) return error('Connectez-vous avec votre compte pour jouer.', 401);

    const game = await getDrawGame(serviceDb(), id);
    if (!game) return error('Partie introuvable', 404);

    // L'écran joueur demande « ?as=player » : un animateur (ou administrateur) qui joue aussi sa propre partie doit y voir
    // SA vue de joueur (communicant ou dessinateur), pas la vue animateur.
    const url = new URL(request.url);
    const seated = findPlayerByUser(game.state, sub);
    const wantsPlayer = url.searchParams.get('as') === 'player';
    let kind: ReturnType<typeof drawViewerKind> =
      wantsPlayer && seated ? { kind: 'player', playerId: seated.id }
      : game.ownerId === sub ? { kind: 'host' }
      : seated ? { kind: 'player', playerId: seated.id }
      : null;
    if (!kind) {
      // Ni propriétaire ni joueur : seul un administrateur peut lire (contrôle complet du compte).
      const viewer = await requireViewer();
      if (!viewer.ok) return viewer.response;
      kind = drawViewerKind(viewer, game);
    }
    if (!kind) return error('Partie introuvable', 404);

    const state = await settleDraw(id, game.state);
    // L'écran a déjà cette version (« ?v= ») : rien à renvoyer. Pendant la révélation, l'état contient tous les traits
    // (jusqu'à environ 1 Mo) : sans ce contrôle, chaque écran le retéléchargeait toutes les 2 secondes.
    const version = state === game.state ? game.version : null;
    const known = Number(url.searchParams.get('v'));
    if (version !== null && known === version) return json({ unchanged: true, version, serverNow: Date.now() });
    return json({ game: viewFor(state, kind), version, serverNow: Date.now() });
  } catch (cause) {
    return serverError('dessin GET', cause);
  }
}
