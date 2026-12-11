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

## Lots 2 et 3 : joueurs, données, fiche participant

| Route | Appelant | Rôle |
| --- | --- | --- |
| `GET /api/jeux/leadership/games/[id]/slots` | jeu (jeton du poste) | places : `waiting` / `joined`, `playerRef`, pseudo — jamais d'identité |
| `POST …/games/[id]/slots/[1-4]/ticket` | jeu | ticket à usage unique (10 min) → `joinUrl` à afficher en QR |
| `DELETE …/games/[id]/slots/[1-4]` | jeu | libère la place |
| `POST /api/jeux/leadership/tickets/claim` | joueur connecté (cookies) | `{ ticket, nickname }` ; participant ou animateur (essai) |
| `POST …/games/[id]/events` | jeu (jeton du poste ou jeton d'envoi) | 1 à 200 événements, idempotent, `accepted` = event_id conservés |
| `DELETE …/games/[id]/rounds/[r]/events` | jeu | manche rejouée après interruption |
| `PUT …/games/[id]/rounds/[r]/results` | jeu | rapport de manche ; conservé seulement si le Chef est un participant HAPPI |
| `POST …/games/[id]/observations` | jeu | grille de l'animateur ; conservée seulement pour les participants HAPPI |
| `POST …/games/[id]/finish` | jeu | clôture, `{ received, announced, complete }` |

`POST /games` renvoie aussi un **jeton d'envoi** (7 jours) limité aux données de cette partie : le jeu finit
d'envoyer sa file après l'expiration du poste (12 h) ou une coupure réseau.

Page joueur : `/jouer/leadership?t=<ticket>`. Fiche participant (formateurs) : section « HAPPI Leadership (hors
bilan) » — indicateurs des manches où la personne était Chef, avec leur confiance, et relevés de l'animateur.
Invités : aucune place côté serveur ; leurs événements gardent un identifiant local sans lien avec une personne.
Export « Mes données » (`/api/exports/mes-donnees`, section `happi_leadership`) : `src/lib/jeux/leadership/export.ts`,
lu avec la clé de service pour l'identifiant de participant de la session seulement ; actions du joueur avec les autres
joueurs masqués (`export-mask.ts`), indicateurs normalisés, relevés sans auteur, jamais d'empreinte de ticket ou de jeton.

Migration : `supabase/migrations/20261211100000_game_leadership_play.sql`. Conservation (registre des
traitements, T13) : purge quotidienne par la tâche planifiée `/api/cron/purges` (`vercel.json`, 3 h 30 UTC ; sur
LWS, tâche cron de `docs/hebergement-lws.md` §5) : parties de plus de 24 mois avec tout ce qui en dépend
(`purge_old_game_leadership()`) et postes inutiles (`purge_expired_leadership_devices()`).

## Vérifications
- Tests unitaires : `src/lib/jeux/leadership/*.test.ts`.
- Tests de sécurité (pile locale Docker, `npm run db:start`) : `tests/security/game-leadership.test.ts` (RLS, contraintes,
  journal, liste blanche des lecteurs).
- Parcours complet par HTTP, contre l'application lancée (`npm run dev`) :
  `HAPPI_E2E_BASE_URL=http://localhost:3000 npx vitest run --project security tests/security/game-leadership-flow.test.ts`.
  `HAPPI_E2E_SESSION_DIRS` (dossiers séparés par « ; ») ajoute l'envoi de sessions réellement enregistrées par le jeu.
- Types : `database.types.ts` complété à la main pour ces tables ; à régénérer à la prochaine génération des types.
