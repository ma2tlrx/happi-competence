import type { Metadata } from 'next';
import Link from '@/components/ui/link';

import { DrawCreate } from '@/components/jeux/dessin/draw-create';
import { PageHeader } from '@/components/ui/primitives';
import { requireGamesAccess } from '@/lib/jeux/page-access';

export const metadata: Metadata = { title: 'Communication par dessin' };

export default async function DrawHomePage() {
  await requireGamesAccess();
  return (
    <>
      <PageHeader
        back={
          <Link href="/jeux" className="font-medium text-petrol-700 underline underline-offset-4 hover:text-petrol-950">
            ← Jeux d’animation
          </Link>
        }
        title="Communication par dessin"
        description="Un communicant décrit une image que les dessinateurs ne voient pas ; chacun dessine sa couleur sur son écran, puis les dessins sont réunis. À jouer sur ordinateur, avec 2 à 4 joueurs."
      />
      <DrawCreate />
    </>
  );
}
