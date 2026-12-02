import type { Metadata } from 'next';

import { DrawHost } from '@/components/jeux/dessin/draw-host';
import { GameShell } from '@/components/jeux/shared/game-shell';
import { requireGamesAccess } from '@/lib/jeux/page-access';

export const metadata: Metadata = { title: 'Animer une partie de dessin' };

/** Écran de l'animateur : accès réservé, contrôlé côté serveur, dans la mise en page immersive des jeux. */
export default async function DrawHostPage({ params }: { params: Promise<{ gameId: string }> }) {
  await requireGamesAccess();
  const { gameId } = await params;
  return (
    <GameShell back={{ href: '/jeux', label: 'Quitter' }}>
      <DrawHost gameId={gameId} />
    </GameShell>
  );
}
