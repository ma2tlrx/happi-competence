# Jeu « Communication par dessin » (en construction)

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
- Aucun score de ressemblance : le jeu est un support d'observation et de débriefing.

## Fait

| Brique | Fichiers |
| --- | --- |
| Couleurs, plan 4:3 (400 × 300) | `palette.ts` |
| 20 images, rendu SVG | `images.ts`, `render.ts` |
| Traits en coordonnées relatives, nettoyage serveur | `strokes.ts` |
| Moteur pur (salon, rôles, rotation, couleurs, chronomètre, révélation, vues par rôle) | `engine.ts` |
| Tests (25) | `*.test.ts` |

## À faire

1. Base : table d'état de partie (comme `game_undercover_games`), routes `/api/jeux/dessin/…`, diffusion + relecture.
2. Écrans : configuration, salon, communicant, dessinateur (canvas, annuler, effacer, raccourci Ctrl+Z), révélation (côte à côte,
   superposition, révélation par couleur), fin de partie.
3. Observation en direct : panneau animateur (comportements à relever par joueur, notes libres), table dédiée à RLS formateurs
   uniquement, lien avec la session si la partie est lancée depuis le lecteur. À valider : lien éventuel avec les évaluations.
4. Résultats non évaluatifs (« Mes jeux »), docs, tests e2e.
