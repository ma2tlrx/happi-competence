import type { Metadata } from 'next';

import { LeadershipJoin } from '@/components/jeux/leadership/leadership-join';
import { GameShell } from '@/components/jeux/shared/game-shell';
import { homePathFor } from '@/lib/auth/session';
import { suggestNickname } from '@/lib/jeux/nickname';
import { requirePlayer } from '@/lib/jeux/page-access';

export const metadata: Metadata = { title: 'HAPPI Leadership — rejoindre la partie' };

/**
 * Téléphone du joueur, ouvert par le QR code affiché par le jeu HAPPI Leadership. Réservé aux participants connectés
 * (et aux animateurs, en essai) ; la connexion ramène ici avec le ticket. Le ticket n'est validé qu'au clic.
 */
export default async function LeadershipJoinPage({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  const { t } = await searchParams;
  const raw = Array.isArray(t) ? t[0] : t;
  const ticket = raw && /^[A-Za-z0-9_-]{43}$/.test(raw) ? raw : '';
  const { user, trial } = await requirePlayer(ticket ? `/jouer/leadership?t=${ticket}` : '/jouer');
  return (
    <GameShell back={{ href: homePathFor(user), label: 'Retour à mon tableau de bord' }}>
      <LeadershipJoin ticket={ticket} defaultNickname={suggestNickname(user.firstName, user.lastName)} trial={trial} />
    </GameShell>
  );
}
