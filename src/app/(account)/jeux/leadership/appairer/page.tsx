import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from '@/components/ui/link';

import { DevicePairing } from '@/components/jeux/leadership/device-pairing';
import { PageHeader } from '@/components/ui/primitives';
import { normalizeUserCode, formatUserCode } from '@/lib/jeux/leadership/pairing';
import { getCurrentUser } from '@/lib/auth/session';
import { loginUrl } from '@/lib/jeux/client-http';
import { requireGamesAccess } from '@/lib/jeux/page-access';

export const metadata: Metadata = { title: 'Appairer un poste HAPPI Leadership' };

/**
 * Animateur : approuve le code affiché par le jeu HAPPI Leadership sur un PC d'atelier (QR code scanné avec le
 * téléphone, ou code saisi). Réservé aux formateurs et administrateurs `games.manage` ; l'API refait le contrôle.
 */
export default async function LeadershipPairPage({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const raw = (await searchParams).code;
  const code = typeof raw === 'string' ? normalizeUserCode(raw) : null;
  // QR code scanné sans être connecté : la connexion ramène ici avec le code.
  if (!(await getCurrentUser())) redirect(loginUrl(code ? `/jeux/leadership/appairer?code=${formatUserCode(code)}` : '/jeux/leadership/appairer'));
  await requireGamesAccess();
  return (
    <>
      <PageHeader
        back={
          <Link href="/jeux" className="font-medium text-petrol-700 underline underline-offset-4 hover:text-petrol-950">
            ← Jeux d’animation
          </Link>
        }
        title="Appairer un poste HAPPI Leadership"
        description="Le jeu installé sur le PC de la salle affiche un code. Approuvez-le pour que ce poste puisse créer des parties en votre nom pendant 12 heures."
      />
      <DevicePairing initialCode={code ? formatUserCode(code) : ''} />
    </>
  );
}
