# Pistes métiers du bilan (recommandations ROME)

Trois pistes de métiers à explorer, calculées **sans IA** et de façon **déterministe** à la création d'un bilan, puis figées avec le reste du bilan
(`ReportData.careerPaths`, moteur `pistes-2.0`). Ce sont des **recommandations** : aucun score, rang ni pourcentage n'est
affiché ni conservé, aucun niveau n'est modifié. Code : `src/lib/career-paths/`.

## Depuis `pistes-2.0` : le projet de la personne d'abord

Retour terrain : les pistes « rapprochaient » des savoir-être communs à des centaines de fiches et donnaient des métiers sans
rapport avec le projet (« animateur dans les écoles » → mandataire judiciaire, guide de pêche, traitement thermique ; « Vente » →
horloger). Le choix part désormais de ce que la personne a déclaré au questionnaire d'accueil (`engine.ts`) :

1. **Projet écrit** (« Ambitions ») : les fiches dont une appellation reprend les mots du projet (« animateur », « vente »,
   « accueil touristique »…), sans les formules (« je voudrais », « formation », « je ne sais pas »…, `PROJECT_STOPWORDS`) et avec
   quelques équivalences (« vente » → « vendeur », `PROJECT_SYNONYMS`). Jusqu'à **deux** pistes, « En lien avec votre projet » ;
   la seconde doit être un métier d'entrée ou reprendre deux mots du projet. Les métiers hors de portée même avec une formation
   sont écartés (« Ingénieur » pour « climatisation » sans diplôme). Le texte du projet n'est jamais conservé dans le bilan.
2. **Secteurs visés** : un **métier d'entrée** par secteur, à tour de rôle, pris dans une liste choisie par secteur
   (`SECTOR_STARTER_FICHES`, `sectors.ts`, éditable : vendeur, employé de rayon, équipier de restauration, animateur jeunesse,
   aide-soignant, agent de sécurité, préparateur de commandes…), accessible avec le parcours déclaré.
3. **Ni projet ni secteur** : métiers d'entrée de tous horizons (`GENERAL_STARTER_FICHES`), seulement si des points d'appui y mènent.
4. Les **points d'appui** et les correspondances validées ne choisissent plus le métier : ils départagent les trois premiers
   métiers d'entrée d'un secteur (`STARTER_CHOICE`) et disent « ce qui vous en rapproche ». Une piste issue du projet ou d'un
   secteur peut n'afficher aucun savoir-être. Plus d'« ouverture » prise au hasard hors des choix de la personne.
5. Trois pistes au plus, dans trois domaines professionnels différents ; moins de trois si les choix déclarés n'en donnent pas plus.

Les règles « Rapprochement d'une fiche », « Domaine professionnel », « Trois pistes impartiales » et « pistes-1.2 » ci-dessous
décrivent les versions précédentes : les bilans déjà créés gardent leurs pistes ; « Générer un nouveau bilan » applique `pistes-2.0`.

## D'où viennent les données

| Donnée | Source | Remarque |
| --- | --- | --- |
| Points d'appui | règle **existante** du moteur d'évaluation (`highlights.strengths`, à partir de 4 compétences observées dans un référentiel) | aucun seuil nouveau |
| Lien compétence HAPPI ↔ savoir-être ROME | `skill_mappings` au statut **validé** (Administration › Référentiels › Correspondances) | 30 propositions en base (`supabase/data/rome-propositions.sql`), à valider par un administrateur |
| Fiches qui mobilisent chaque savoir-être | fichier France Travail « arborescence simplifiée des compétences » 26M10, colonne « Liste des fiches ROME mobilisant l'objet » | table `rome_fiche_savoir_etre` (6 343 liens) |
| Domaines, fiches, appellations | fichier France Travail « arborescence principale du ROME » (19-10-2026) | tables `rome_domains` (14 + 110), `rome_fiches` (1 923) |
| Secteurs visés | questionnaire d'accueil (`participant_intakes.sectors`) | utilisés pour le calcul, **jamais conservés dans le bilan** |

Chargement du référentiel : `python3 -I scripts/rome/build-reference-sql.py --arborescence … --competences … --sortie /tmp/rome.sql`
(fichiers officiels gardés hors du dépôt), puis exécuter le SQL produit avec la clé de service (rejouable).

## Règles (`src/lib/career-paths/engine.ts`)

1. **Ancrages** : savoir-être ROME reliés aux points d'appui par une correspondance validée. Poids du lien : équivalent 1, proche 0,75,
   partiel 0,5 (réglage par défaut, `LINK_WEIGHTS`).
2. **Rapprochement d'une fiche** : somme, sur ses savoir-être qui sont des ancrages, de poids × rareté, avec rareté = ln(1 + N / n)
   (N fiches au total, n fiches qui demandent ce savoir-être). La rigueur (1 238 fiches) distingue moins que « inspirer, donner du sens »
   (82 fiches).
3. **Domaine professionnel** : jugé sur la **moyenne** de toutes ses fiches (0 pour une fiche sans ancrage), pour recommander un domaine
   où les points d'appui comptent souvent, plutôt qu'un métier de niche ; illustré par sa fiche la plus proche (à égalité : attentes de la
   fiche le mieux couvertes, puis famille de métiers la plus large, puis code).
4. **Trois pistes impartiales**, dans trois domaines professionnels différents et si possible trois grands domaines :
   - secteurs déclarés : jusqu'à **deux** pistes dans ces secteurs (de préférence deux secteurs différents), puis **au moins une ouverture**
     hors de ces secteurs, pour ne pas enfermer la personne dans ses premiers choix ;
   - aucun secteur déclaré (ou « Autre » seul) : trois pistes d'après les seuls points d'appui.
5. **Jamais de piste au hasard** : sans référentiel, sans correspondance validée, sans point d'appui ou sans ancrage, aucune piste ;
   le brouillon l'explique, le bilan remis omet la section. Moins de trois domaines possibles : moins de trois pistes (le chapeau s'accorde).
6. Exemples de métiers : trois appellations officielles de la fiche, sans doublon, les plus accessibles d'abord.
7. **Parcours déclaré** (depuis `pistes-1.1`, `src/lib/career-paths/access.ts`) : le niveau d'études, l'expérience et le projet à
   deux ans du questionnaire d'accueil écartent les métiers irréalistes. Le ROME stocké ne donne pas le diplôme requis : il est estimé
   d'après l'intitulé (« Ingénieur », « Médecin », « …logue », « Directeur » → études longues ; « Responsable », « Chef de projet »,
   « Infirmier », « Développeur »… → Bac+2/3 ; « Technicien » → premier diplôme professionnel ; le reste → sans exigence particulière).
   Un métier est retenu s'il demande au plus **un** niveau au-dessus de celui de la personne (deux si elle prévoit des études ou une
   alternance) ; sans aucune expérience, les postes d'encadrement sont écartés (sauf chef d'équipe, de rang, de rayon…). Une fiche
   est jugée sur son intitulé principal ; ses exemples ne gardent que les appellations accessibles. Sans niveau d'études connu, seuls les métiers à études longues sont écartés (prudence : le public HAPPI vise l'emploi à court terme).
   Le parcours n'est jamais copié dans le bilan : seul l'indicateur `adapted` y figure. Exemple : une personne sans diplôme ne se voit
   plus proposer « Chef de laboratoire » ; sur les 1 923 fiches, environ 1 050 restent accessibles.

Secteurs du questionnaire → ROME (`src/lib/career-paths/sectors.ts`, alignement de nomenclatures modifiable) :
Commerce & vente → D, M17 · Informatique & numérique → M18, I14 · Santé & social → J, K11, K12, K13 · Sécurité & défense → K17, K25 ·
Art & design → B, E, L11, L12, L13, L15 · Hôtellerie & restauration → G11, G13 à G18 · BTP & artisanat → F, B, D11 ·
Sport & animation → G12, L14, K12 · Finance & gestion → C, M12, M13, M14 · Éducation & formation → K21 · Transport & logistique → N ·
Industrie & production → H, I · Autre → aucun.

**Depuis `pistes-1.2`** (retour terrain : « instruments de musique », « services funéraires » proposés sans lien avec le profil) :
- les savoir-être ROME sont trop généraux pour justifier un métier de niche : hors des secteurs déclarés, les pistes ne viennent que
  de familles « grand public » qui recrutent largement des personnes en insertion (`MAINSTREAM_SUBDOMAINS`, `sectors.ts`, éditable) ;
  dans un secteur déclaré, toutes les familles restent possibles (une personne qui vise l'art peut se voir proposer la lutherie) ;
- la moyenne d'une famille est lissée (`SMOOTHING` = 6 fiches fictives à 0) : une famille de 5 fiches ne l'emporte plus sur une
  famille de 50 grâce à quelques correspondances ;
- la fiche qui illustre une famille est choisie proche des points d'appui, courante (nombre d'appellations) et d'accès simple.

Toute modification de ces règles incrémente `CAREER_PATHS_ENGINE_VERSION` ; les bilans existants gardent leurs pistes.

## Dans le bilan

Synthèse de 5 pages : page 5, « Des métiers à explorer » (trois blocs côte à côte). Version détaillée : section « Pistes à explorer », après « Recommandations », dans l'aperçu de relecture et le PDF ; masquable par le formateur. Pour chaque
piste : grand domaine, domaine professionnel, origine, exemples de métiers, savoir-être qui en rapprochent et compétences HAPPI observées
correspondantes, code de fiche, source. Les pistes ne sont pas transmises à la rédaction par IA ni à la version facile à lire.

## Choix du formateur

Sur un brouillon, la rubrique « Pistes métiers » de l'éditeur montre les trois pistes recommandées.
Le formateur peut remplacer chacune par n'importe quelle fiche ROME : liste déroulante groupée par
domaine professionnel, avec une recherche sur le code, le domaine et **toutes** les appellations
(« caissier » trouve « Hôte / Hôtesse de caisse »). « Revenir à la recommandation » annule le choix.

- Les pistes calculées restent figées dans les résultats du bilan (`data.careerPaths`, immuable) ; les
  choix sont des réglages du brouillon (`options.careerPathChoices`, trois emplacements, `null` = piste
  recommandée) et se figent à la validation.
- Une piste choisie est construite comme une piste recommandée (`careerPathForFiche`) : famille de
  métiers, intitulé principal de la fiche puis deux autres appellations, savoir-être de la fiche qui
  rejoignent les points d'appui. Aucun filtre d'accessibilité : le choix du formateur prime.
- Elle porte la mention « Choisie avec votre formateur », et la source précise que les pistes ont été
  « ajustées avec votre formateur ».
- Le référentiel ROME est gardé une heure en mémoire du serveur pour la recherche (données publiques,
  identiques pour tous).

## Limites connues

- Le ROME dit qu'une fiche **mobilise** un savoir-être, pas à quel niveau : aucune correspondance de niveau n'est faite.
- Le ROME ne donne pas le niveau de diplôme : une piste peut viser des métiers réglementés (ex. santé). Le chapeau le rappelle ; un filtre
  (par exemple exclure les praticiens médicaux J11 et J12) serait une décision de l'équipe HAPPI.
- Les savoir-être sont transverses : ils orientent vers des familles de métiers, pas vers un métier précis. Les secteurs déclarés et
  l'échange avec le conseiller restent indispensables.
- RGPD : voir le registre des traitements, T11 (profilage sans décision automatisée ; point résiduel sur l'étiquette « secteur visé »).
