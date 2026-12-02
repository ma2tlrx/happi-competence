import type { Metadata } from 'next';

import { DrawPlayer } from '@/components/jeux/dessin/draw-player';
import { GameShell } from '@/components/jeux/shared/game-shell';
import { requirePlayer } from '@/lib/jeux/page-access';

export const metadata: Metadata = { title: 'Communication par dessin' };

/** Écran du joueur : participant connecté (ou animateur en essai). L'identité vient de la session, pas de l'adresse. */
export default async function DrawPlayerPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const { trial } = await requirePlayer(`/jouer/dessin/${gameId}`);
  return (
    <GameShell>
      <DrawPlayer gameId={gameId} trial={trial} />
    </GameShell>
  );
}
