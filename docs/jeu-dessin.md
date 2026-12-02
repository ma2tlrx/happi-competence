# Jeu « Communication par dessin »

Jeu d'animation HAPPI : 1 communicant (voit l'image de référence) et 1 à 3 dessinateurs (ne la voient jamais avant la
révélation, une couleur chacun). Même cadre que Quiz et Undercover : participants connectés, code + QR, formateur
animateur (`games.manage`), mode essai. Voir aussi [jeux.md](jeux.md).

## Décisions (validées avec le porteur du projet)

- **Rôles** : le formateur choisit le premier communicant ; le rôle **tourne à chaque manche** (ordre d'arrivée).
- **Communication** : oral en salle, trois modes : *tout le monde peut poser des questions* ; *seul le communicant pose des
  questions* ; *les dessinateurs questionnent, le communicant répond par oui ou non*.
- **Bibliothèque** : 20 images vectorielles (8 faciles, 8 moyennes, 4 difficiles), extensible (`src/lib/jeux/dessin/images.ts`).
- **Observation** : le formateur doit pouvoir noter et relever des comportements **pendant** la partie (aide-mémoire horodatés,
  même esprit que les « points en direct » du lecteur : jamais visibles du participant ni de l'organisme). À concevoir : voir ci-dessous.
- **Appareils** : surtout des **ordinateurs** (souris, grand plan de travail) ; tablette et téléphone restent possibles.
- **Couleurs** : c'est le **communicant** qui les attribue aux dessinateurs, sur un écran dédié (il voit l'image). Le chronomètre ne démarre
  qu'à sa validation. Règles : chaque dessinateur reçoit au moins une couleur, chaque couleur de l'image va à un seul dessinateur. Secours :
  l'animateur peut appliquer la répartition automatique.
- **KPI d'observation** (pour le débriefing et la construction d'un profil) : voir « Indicateurs ». Aucun score de ressemblance.
- Aucun score de ressemblance : le jeu est un support d'observation et de débriefing.

## Indicateurs (KPI) recueillis par manche

Ils décrivent ce qui s'est passé ; ils ne mesurent ni une compétence, ni la qualité du dessin. Réservés à l'animateur (jamais aux joueurs
pendant la partie). Deux sources : le **serveur** (fiable) et l'**écran du joueur** (déclaré, indicatif, borné et nettoyé).

| Qui | Indicateur | Source |
| --- | --- | --- |
| Dessinateur | traits conservés, points, longueur tracée, traits par couleur, part du plan touchée | serveur (depuis les traits) |
| Dessinateur | traits tracés au total, retours en arrière, « tout effacer », temps stylo posé, délai avant le 1er trait, plus longue pause | écran (déclaré) |
| Dessinateur | délai avant l'envoi final | serveur (horloge) |
| Dessinateur | part de temps active, part de traits annulés ou effacés | calculés |
| Communicant | temps de répartition des couleurs, nombre de modifications avant validation | serveur / écran |
| Communicant | durée réelle du dessin | serveur |

À venir : questions posées / réponses (relevées par l'animateur, l'oral n'étant pas mesurable), enregistrement durable par joueur et par manche
(table à accès formateurs seulement, conservation à fixer, ligne à ajouter au registre des traitements : ce sont des données de comportement
sur des personnes identifiables), puis synthèse « profil » descriptive.

## Fait

| Brique | Fichiers |
| --- | --- |
| Couleurs, plan 4:3 (400 × 300) | `palette.ts` |
| 20 images, rendu SVG | `images.ts`, `render.ts` |
| Traits en coordonnées relatives, nettoyage serveur | `strokes.ts` |
| Moteur pur (salon, rôles, rotation, attribution des couleurs par le communicant, chronomètre, révélation, vues par rôle) | `engine.ts` |
| Indicateurs (KPI) | `stats.ts`, `roundKpis` dans `engine.ts` |
| Tests (37) | `*.test.ts` |

## État

Tout le parcours est développé : création (`/jeux/dessin`), salon avec code et QR, choix du communicant, répartition des couleurs par le communicant,
dessin (souris, stylet ou doigt ; annuler, effacer, Ctrl + Z), chronomètre serveur, révélation (côte à côte, superposition avec curseur, couleur par couleur),
rotation du communicant, panneau d'observation de l'animateur (indicateurs en direct, comportements, notes), enregistrement des indicateurs, fin de partie.

## Vérifié / non vérifié

- Vérifié : moteur (tests unitaires), schémas, migration (rejouée sur une base de test), compilation et build, écrans de bout en bout dans un navigateur
  avec le vrai moteur et une API simulée (salon → répartition → dessin → révélation → manche suivante, relevés, secours animateur), alignement des traits entre écrans de tailles différentes.
- **Non vérifié** : routes contre une vraie base Supabase (aucune pile locale dans l'environnement de développement), tests de sécurité RLS des nouvelles tables
  (`npm run test:security` demande la pile locale), essai avec plusieurs vrais postes, tablettes et téléphones.

## Pistes ultérieures

Images ajoutées par le formateur (SVG contrôlés), mode écrit, vue en direct des écrans pour l'animateur, couleurs accessibles (motifs), synthèse descriptive d'un profil
à partir des indicateurs, rattachement éventuel aux évaluations (décision à prendre), export « Mes données ».
