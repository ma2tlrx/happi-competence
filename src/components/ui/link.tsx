import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/**
 * Lien interne de l'application connectée, SANS préchargement automatique.
 *
 * Par défaut, Next.js précharge chaque lien visible : sur une page de l'espace formateur, cela
 * faisait jusqu'à 38 requêtes vers le serveur (chacune vérifiant la session et lisant la base)
 * pour un seul affichage. Sur un hébergement mutualisé, avec plusieurs personnes connectées,
 * c'était la première cause de lenteur. La page est chargée au clic seulement.
 */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
