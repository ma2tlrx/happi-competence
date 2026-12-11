# Jeu « HAPPI Leadership » (jeu Unity sur PC d'atelier)

Jeu coopératif local (1 à 4 joueurs, Chef tournant) développé dans un projet Unity séparé. Il sert d'outil
d'observation : indicateurs de leadership versionnés (`kpi-x.y`), **hors bilan, hors passeport, hors impact**.
Conception complète : `Docs/HAPPI_INTEGRATION_AUDIT.md` du projet Unity.

## Principe de sécurité
- Le jeu ne détient **aucune clé Supabase ni secret serveur**. Il n'appelle que `/api/jeux/leadership/**`.
- Il s'authentifie par un **jeton d'appareil** opaque (256 bits, `Authorization: Bearer`), délivré après approbation
  d'un animateur (`games.manage`). Seule l'empreinte SHA-256 est conservée. Durée 12 h, révocable.
- À chaque appel, le compte de l'animateur est revérifié (actif, `games.manage`) : désactiver le compte coupe le poste.

## Lot 1 (branche `jeu-leadership/integration`) : appairage et parties

| Route | Appelant | Rôle |
| --- | --- | --- |
| `POST /api/jeux/leadership/devices` | jeu, sans compte (limité par IP) | demande d'appairage → `deviceCode` (secret gardé par le jeu), `userCode`, `verificationUrl` (QR), `expiresIn` 600 s, `interval` 2 s |
| `POST /api/jeux/leadership/devices/approve` | animateur connecté (cookies, même origine) | approuve `userCode` |
| `POST /api/jeux/leadership/devices/token` | jeu, avec `deviceCode` | 202 en attente · 200 `{ token, expiresAt }` (une seule fois) · 410 expiré/révoqué/déjà délivré |
| `DELETE /api/jeux/leadership/devices/current` | jeu (jeton) | désappaire le poste |
| `POST /api/jeux/leadership/games` | jeu (jeton) | crée une partie `{ scenarioId, scenarioVersion, gameVersion }` → `{ gameId, code }` |

Page animateur : `/jeux/leadership/appairer?code=ABCD-EF23` (ouverte par le QR code ; renvoie à la connexion si besoin).

Tables (`supabase/migrations/20261211090000_game_leadership.sql`) : `game_leadership_devices` (serveur seulement),
`game_leadership_games` (lecture : animateur propriétaire et administrateur). Journal : approbation, révocation,
création de partie (identifiants seulement). Purge : `purge_expired_leadership_devices()`.

## À faire (lots suivants)
- Places des joueurs (tickets QR, `/jouer/leadership`, `playerRef` propre à la partie), invités sans donnée serveur.
- Envoi des événements (lots idempotents), des indicateurs par manche, clôture ; jeton d'envoi différé.
- Grille de l'animateur, affichage formateur sur la fiche participant, conservation 24 mois, ligne T13 du registre.

## Vérifications
- Tests unitaires : `src/lib/jeux/leadership/pairing.test.ts`.
- Tests de sécurité (pile locale Docker, `npm run db:start`) : `tests/security/game-leadership.test.ts`.
- Types : `database.types.ts` complété à la main pour les deux tables ; à régénérer depuis la pile locale.
