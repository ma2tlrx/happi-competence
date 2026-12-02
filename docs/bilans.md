# Bilans HAPPI

Un bilan est un document professionnel (PDF A4) qui présente, pour un participant,
ce que les formateurs ont observé pendant le programme : niveaux atteints,
observations par session, analyse rédigée, recommandations et méthodologie. Il se
remet au participant et à la structure qui l’accompagne.

## Parcours

1. **Fiche participant → « Bilan HAPPI »** (formateurs du participant, administrateurs).
2. **Générer le bilan** : les résultats validés sont *figés* dans une nouvelle version,
   puis l’IA rédige le texte (si une clé est configurée). Durée : 30 s à 2 min.
3. **Relire** : aperçu fidèle (le PDF lui-même, dans la page) et formulaire de
   relecture : introduction, profil, façon d’agir, fiches par compétence,
   recommandations, synthèse, limites. On peut aussi :
   - masquer des sections ;
   - indiquer la structure accompagnatrice ;
   - ajouter des observations complémentaires du formateur.
4. **Régénérer le texte** si besoin : les résultats ne bougent pas.
5. **Valider** : le bilan est figé et devient téléchargeable par le participant (« Mon
   bilan ») et par son organisme (fiche participant, si l’organisme a le droit
   d’export).
6. **Générer un nouveau bilan** plus tard : nouvelle version, les anciennes restent
   consultables à l’identique.

## Ce qui alimente le bilan

| Donnée | Source | Remarque |
| --- | --- | --- |
| Niveaux par compétence | `evaluation_scores` des évaluations **validées** | saisis par les formateurs ; aucun score automatique de jeu n’existe dans HAPPI |
| Observations par session | idem, avec la session et la date | une observation = une note non nulle sur une session |
| Commentaires par compétence | `evaluation_scores.comment` | partagés avec le participant |
| Commentaires de session | `evaluation_comments` (`observation`, `advice`) | les notes `private` ne sont **jamais** utilisées |
| Auto-évaluation | questionnaire initial | affichée à part, jamais confondue avec l’observation |
| Jeux et activités | titres du support pédagogique publié de chaque session suivie | « au programme » : le déroulé prévu, pas une trace de partie |
| Référentiels, échelles, définitions, descriptions de niveaux | versions publiées des référentiels | version enregistrée dans le bilan |

## Règles (version `bilan-1.1`, `src/lib/report/build.ts`)

- **Valeur retenue** : celle du moteur d’évaluation existant, selon la règle de la
  version du référentiel (aujourd’hui « dernière observation » pour les deux
  référentiels). Aucune formule existante n’a été modifiée.
- **Niveau** : libellé officiel de l’échelle du référentiel (niveau atteint, arrondi
  à l’inférieur si la valeur est décimale). Aucun seuil nouveau n’a été inventé.
  Les formulations proposées dans le cahier des charges (« peu mobilisée »,
  « régulièrement mobilisée »…) n’ont pas été appliquées : les associer aux niveaux
  officiels serait une décision pédagogique à prendre par l’équipe HAPPI.
- **Statut d’observation** : 0 observation → « Non observée » (jamais un zéro, jamais
  un niveau faible) ; 1 → « 1 observation · à confirmer » ; 2 ou plus → « Observée en
  N sessions ».
- **Pas de score global** : les deux référentiels n’ont pas la même échelle
  (1 à 5 et 1 à 4) ; la synthèse se fait par référentiel.
- **Points d’appui / à développer / en progression** : fonction `highlights` du
  moteur existant, seulement à partir de 4 compétences observées dans un référentiel ;
  une compétence au même niveau que les points d’appui n’est jamais classée « à
  développer ».
- **Lecture du profil** : « niveaux proches » si l’écart entre le niveau le plus haut
  et le plus bas observés est d’au plus 1 ; « contrastés » à partir de 2 ;
  « indéterminé » sous le seuil de 4 compétences observées.
- **Suffisance des données** : `none` sans observation, `limited` avec moins de deux
  sessions évaluées ou un référentiel sous le seuil, `sufficient` sinon.
- **Données manquantes** listées en clair dans l’interface et dans le bilan.

- **Pistes à explorer** (depuis `bilan-1.1`) : trois pistes de métiers ROME, calculées sans IA ; règles dans
  `docs/pistes-metiers.md`. Absentes des bilans antérieurs.

Toute modification de ces règles doit incrémenter `REPORT_ENGINE_VERSION`
(`src/lib/report/model.ts`) ; les bilans existants gardent leurs valeurs.

## Rédaction par IA (`src/lib/report/ai.ts`)

- **Fournisseur** : OpenRouter (`OPENROUTER_API_KEY`, point d’accès compatible avec
  l’API Claude) ou API Claude directe (`ANTHROPIC_API_KEY`). Modèle par défaut :
  Claude Opus 5.5 ; `REPORT_AI_MODEL` le remplace. Clés côté serveur uniquement.
- **Données envoyées** : le dossier de `src/lib/report/prompt.ts`. Il contient les
  niveaux, les observations, les commentaires partagés et les activités. Il ne
  contient ni nom, ni structure, ni formateur. Le texte s’adresse au participant en
  le vouvoyant.
- **Sortie structurée** : JSON validé par le schéma `reportContentSchema`
  (`src/lib/report/content.ts`), puis contrôlé par `checkContent` :
  - aucune note chiffrée dans le texte ;
  - pas de fiche pour une compétence non observée ;
  - chaque constat rattaché à une session réellement évaluée ;
  - longueurs maximales.

  En cas d’écart, une seconde demande liste les corrections ; si l’écart persiste,
  rien n’est enregistré.
- **Erreurs gérées** : clé absente ou refusée, crédit épuisé, saturation, délai,
  refus du modèle, réponse illisible ou tronquée. Le brouillon reste utilisable.
- **Repli** : avec l’API Claude directe, le repli automatique en cas de refus est
  activé (`fallbacks: "default"`).

## Versions et droits (`supabase/migrations/20261112090000_participant_reports.sql`)

- `data` (résultats) est **immuable** ; `content` se modifie tant que le bilan est en
  brouillon ; un bilan validé ne se modifie ni ne se supprime.
- La base fixe le numéro de version, l’auteur, la date et l’auteur de la validation.
- Lecture : administrateurs et formateurs du participant (tout) ; participant et
  organisme rattaché (bilans validés uniquement). Écriture : administrateurs et
  formateurs du participant.
- Journal : `report.created`, `report.content_updated`, `report.finalized`,
  `export.report_pdf`.

## PDF (`src/lib/pdf/report/`)

### Synthèse de 5 pages (document par défaut, `synthesis-document.tsx`)

Demande du propriétaire : un bilan court, utile, de **5 pages au maximum**. C'est le PDF téléchargé par défaut
(`/api/exports/bilan/[id]`), pour le formateur, le participant et l'organisme.

1. **L'essentiel** : identité, programme, sessions, « En bref » (`profile.summary`) et, par référentiel, combien de compétences
   observées sont au-dessus, proches ou en dessous de l'auto-évaluation, avec la lecture rédigée (`frameworks[].summary`).
2. **Compétences transversales** et 3. **Habiletés socio-cognitives** : une ligne par compétence, avec son explication en mots simples
   (`src/lib/report/skill-explanations.ts`, textes fixes relus, jamais produits par l'IA), l'auto-évaluation, le niveau observé et
   la comparaison (« Au-dessus », « Proche », « En dessous » : écart d'au moins un niveau, même échelle seulement).
4. **Points d'appui et à développer** (moteur d'évaluation, avec la fiche rédigée `skills[].observed`) et **trois recommandations**.
5. **Des métiers à explorer** (pistes ROME adaptées au parcours, voir docs/pistes-metiers.md), conclusion, phrase finale, méthode et limites.

Chaque page a une hauteur fixe, rognée, et chaque texte est raccourci proprement (fin de phrase ou de mot) à la place disponible : le
document fait toujours exactement 5 pages (test `synthesis-render.test.ts`, y compris avec des textes démesurés). La rédaction par IA
suit les mêmes longueurs (consignes de `prompt.ts`, contrôle de `checkContent`).

### Version détaillée (`report-document.tsx`, `?format=complet`)

Document d'origine, conservé pour les besoins de dossier ; seul à inclure la version facile à lire validée.

- Rendu par `@react-pdf/renderer`, déjà utilisé par le projet : texte sélectionnable,
  graphiques vectoriels, polices DM Sans et Poppins (licence OFL, `public/fonts/report`).
- Pas de dépendance ajoutée.
- Sections :
  - couverture ;
  - introduction et parcours ;
  - profil ;
  - cartographie (radar et jauges) ;
  - façon d’agir (constats datés, matrice des dimensions des habiletés,
    commentaires) ;
  - fiches détaillées ;
  - recommandations ;
  - pistes à explorer (métiers ROME, si disponibles) ;
  - synthèse ;
  - méthodologie et limites.
- Une section sans matière est omise plutôt que remplie ; aucune fiche n’est
  produite pour une compétence non observée.

## Limites connues

- HAPPI n’enregistre aucune donnée issue des jeux eux-mêmes (temps, réussites,
  événements de partie). La « façon d’agir en situation » repose donc sur les
  observations des formateurs. Une matrice de tendances comportementales fondée sur
  des mesures de jeu demanderait de collecter ces données.
- Les compétences transversales sont en référentiel provisoire (signalé dans le bilan).

## Aide à l'observation, version facile à lire, CV de compétences

Migration `supabase/migrations/20261116120000_observation_assistant.sql`.

- **Notes de séance** (page Évaluations d'une séance) : le formateur tape ou dicte
  (Web Speech API du navigateur, `fr-FR` ; selon le navigateur, le son peut être
  transcrit par le service de son éditeur) des notes brutes. « Structurer » envoie les
  notes masquées (`redact.ts`, noms des participants du groupe compris) à l'IA, qui
  renvoie des faits rattachés aux compétences et critères de la séance, avec l'extrait
  qui les justifie (`src/lib/observation/`). Le serveur écarte tout code inconnu, tout
  extrait absent des notes, toute note ou libellé de niveau, tout vocabulaire de
  diagnostic. Les faits cochés sont ajoutés aux commentaires du brouillon, préfixés
  « [Aide IA] » ; aucun niveau n'est saisi, rien n'est validé. Les notes ne sont pas
  enregistrées, sauf ajout explicite aux notes privées de séance (`trainer_notes`).
  Droit vérifié par `public.authorize_observation_assist` (journal
  `ai.observation_structured`, sans texte).
- **Incohérences** (sans IA, `src/lib/observation/consistency.ts`) : commentaire très
  positif avec un niveau dans le tiers bas de l'échelle, ou l'inverse → simple
  avertissement. Lexique provisoire, à valider.
- **Quota IA commun** (`src/lib/ai/quota.ts`) : 10 demandes par heure et par compte,
  toutes aides confondues (bilan, version facile à lire, structuration).
- **Version facile à lire** (`src/lib/report/easy-read.ts`, table
  `participant_report_easy_reads`) : proposée par l'IA ou rédigée à la main à partir
  d'un bilan **validé**, contrôlée par `checkEasyRead` (pas de note chiffrée, rien sur
  les compétences non observées, phrases de 18 mots au plus, une idée par phrase),
  relue puis validée par le formateur. Seule une version validée est visible du
  participant et de son organisme, et figure en dernière section du PDF. Mention :
  « inspirée du FALC, non certifiée ».
- **Écouter** : synthèse vocale du navigateur (`speechSynthesis`, `fr-FR`), lecture,
  pause, reprise, arrêt ; aucun service externe.
- **CV de compétences** (`/api/exports/cv/[participantId]`, participant seulement) :
  une page, compétences observées choisies (14 au plus), libellé du niveau validé, une
  phrase de descripteur, programme et dates, mention de méthode, QR code du lien de
  partage actif le plus récent. Ni commentaires, ni présences, ni organisme.
