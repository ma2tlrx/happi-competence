/**
 * Export « Mes données » du jeu HAPPI Leadership : les événements d'un joueur citent parfois d'autres joueurs
 * (consigne donnée à un coéquipier, aide reçue…) par leur identifiant de partie. Ces identifiants ne concernent pas
 * la personne qui demande ses données : ils sont remplacés par « autre-joueur ». Module pur, testé seul.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const OTHER_PLAYER = 'autre-joueur';

/** Copie de <value> où tout identifiant (UUID) autre que <ownRef> est masqué ; la structure est conservée. */
export function maskOtherPlayers(value: unknown, ownRef: string): unknown {
  if (typeof value === 'string') return UUID.test(value) && value.toLowerCase() !== ownRef.toLowerCase() ? OTHER_PLAYER : value;
  if (Array.isArray(value)) return value.map((item) => maskOtherPlayers(item, ownRef));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, maskOtherPlayers(item, ownRef)]));
  }
  return value;
}
