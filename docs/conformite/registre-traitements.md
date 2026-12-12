# Registre des activités de traitement (article 30 du RGPD)

> **BROUILLON — à valider.** Établi à partir du schéma réel de la base
> (`supabase/migrations/`) en novembre 2026. Les champs « à compléter » relèvent de
> l’entreprise ; les points marqués **[à valider par un juriste]** sont des
> propositions, pas des positions arrêtées. À relire à chaque évolution du schéma.

## Responsable du traitement

| Rubrique | Valeur |
| --- | --- |
| Raison sociale | à compléter (paramètre `legal.company_name`) |
| Adresse | à compléter (`legal.address`) |
| Représentant | à compléter (`legal.publication_director`) |
| Délégué / référent protection des données | à compléter (`legal.dpo_contact`) |
| Rôle de HAPPI | Responsable de traitement quand HAPPI anime le programme ; **sous-traitant** quand un organisme utilise la plateforme pour ses propres participants **[à valider par un juriste]** |

## Sous-traitants communs à tous les traitements

| Sous-traitant | Service | Localisation des données | Transfert hors UE | Contrat |
| --- | --- | --- | --- | --- |
| Supabase | Base de données, authentification, double authentification | UE (Irlande, eu-west-1) | Société américaine : accès possible depuis les États-Unis **[à valider]** | DPA à signer |
| Vercel | Hébergement et exécution de l’application | UE (Dublin, `dub1`) | Société américaine **[à valider]** | DPA à signer |
| OpenRouter | Acheminement des requêtes de rédaction IA | États-Unis | Oui (DPF ou CCT à vérifier) | DPA à signer ; routage sans conservation (ZDR) à activer |
| Anthropic | Modèle de langage (rédaction des bilans) | États-Unis | Oui (DPF ou CCT à vérifier) | DPA à signer (ou API directe) |
| Prestataire SMTP | E-mails de confirmation et de réinitialisation | à compléter | à compléter | à compléter |

## Traitements

### T1. Gestion des comptes et authentification
- **Finalité** : accès sécurisé aux espaces (participant, organisme, formateur, administrateur).
- **Personnes** : participants, membres d’organismes, formateurs, administrateurs.
- **Données** : `profiles` (prénom, nom, e-mail, téléphone, rôle, statut, dates de consentement), `auth.users` (mot de passe haché), `auth.mfa_factors` (secret TOTP, géré par Supabase Auth), `invitation_codes` (empreinte SHA-256 du code), `notifications`.
- **Base légale** : exécution du contrat / de la mission d’accompagnement **[à valider par un juriste]**.
- **Destinataires** : la personne ; les administrateurs.
- **Durée** : durée du compte, puis à définir **[à valider]**.
- **Sécurité** : RLS `profiles_select` (soi-même ou administrateur), garde `private.profiles_guard` (rôle/statut non modifiables par l’utilisateur), double authentification TOTP, limitation de débit.

### T2. Suivi du parcours et des présences
- **Finalité** : organiser les sessions, justifier la réalisation de l’accompagnement auprès des financeurs.
- **Données** : `participants`, `groups`, `group_members`, `group_trainers`, `sessions`, `attendance`, `attendance_history`, `participant_session_notes`, `session_player_states`, `participant_organization_history`.
- **Base légale** : exécution de la mission ; obligations de preuve des financements **[à valider par un juriste]**.
- **Destinataires** : formateurs du groupe (`private.trains_group`, `private.trains_participant`), organisme de rattachement (`private.org_sees_participant`, permission `org.attendance.read`), administrateurs.
- **Durée** : accompagnement + durée à définir (paramètre `platform.data_retention_months`, 36 mois aujourd’hui) **[à valider]**.

### T3. Évaluation des compétences et passeport
- **Finalité** : établir le passeport de compétences à partir d’observations des formateurs et de l’auto-évaluation.
- **Données** : `self_assessments`, `self_assessment_answers`, `evaluations`, `evaluation_scores`, `evaluation_criterion_scores`, `evaluation_comments` (partagés / internes), `evaluation_history`, `trainer_notes` (notes privées).
- **Base légale** : exécution de la mission **[à valider par un juriste]**.
- **Destinataires** : participant (évaluations validées), formateurs du groupe, organisme (évaluations validées, permission `org.evaluations.read`), administrateurs. Notes privées et brouillons : équipe HAPPI seulement.
- **Durée** : comme T2 **[à valider]**.
- **Remarque** : évaluation de personnes vulnérables → AIPD (voir `aipd-preparation.md`).

### T4. Bilans individuels (avec assistance IA facultative)
- **Finalité** : remettre au participant une synthèse rédigée de son parcours, transmissible à sa structure.
- **Données** : `participant_reports` (données figées, texte, origine `content_source` : `ai`, `ai_edited`, `manual`, modèle utilisé).
- **Données transmises à l’IA** : dossier pseudonymisé construit par `buildDossier` (`src/lib/report/prompt.ts`) : ni nom, ni structure, ni formateur ; commentaires filtrés par `redactPersonalData` (`src/lib/report/redact.ts` : e-mails, téléphones, NIR/identifiants, adresses, nom de la personne masqués).
- **Base légale** : exécution de la mission ; l’usage de l’IA pourrait relever du consentement ou de l’intérêt légitime **[à valider par un juriste]**.
- **Destinataires** : participant et organisme (bilans validés), formateurs, administrateurs ; OpenRouter / Anthropic (sous-traitants, hors UE).
- **Transparence** : mention « Texte rédigé avec l’aide d’une intelligence artificielle, relu et validé par le formateur » dans le PDF et à l’écran (règlement (UE) 2024/1689, art. 50).
- **Durée** : comme T2 ; côté prestataires IA : aucune conservation souhaitée (à vérifier contractuellement).

### T5. Organismes partenaires
- **Finalité** : gérer les structures prescriptrices et leurs membres habilités.
- **Données** : `organizations` (nom, type, SIRET, ville, e-mail de contact), `organization_members`.
- **Base légale** : contrat / intérêt légitime **[à valider]**.
- **Durée** : durée de la relation + à définir.

### T6. Formulaire de contact
- **Finalité** : répondre aux demandes.
- **Données** : `contact_messages` (nom, e-mail, structure, profil, message, empreinte HMAC de l’IP).
- **Base légale** : mesures précontractuelles / intérêt légitime **[à valider]**.
- **Durée** : à définir.

### T7. Sécurité, traçabilité et limitation de débit
- **Finalité** : sécurité du service, preuve des actions sensibles, prévention des attaques par essais répétés.
- **Données** : `audit_logs` (identifiants, action, date ; en ajout seul), `private.rate_limit_counters` (empreintes HMAC de l’IP, de l’e-mail ou de l’identifiant ; deux jours au plus).
- **Base légale** : intérêt légitime ; obligation de sécurité (art. 32) **[à valider]**.
- **Destinataires** : administrateurs (journal) ; compteurs accessibles au seul serveur (clé de service).
- **Durée** : journal à définir (purge/archivage annuel suggéré) ; compteurs 48 h.

### T8. Exercice des droits
- **Finalité** : traiter les demandes d’export et de suppression et en garder la preuve.
- **Données** : `data_requests`.
- **Base légale** : obligation légale (art. 12 à 22).
- **Durée** : à définir **[à valider]**.

### T9. Jeux d’animation (Quiz et Undercover) et résultats conservés
- **Finalité** : animer les séances (jeux en direct menés par le formateur) et suivre l’engagement du participant dans ces jeux ; **aucun usage évaluatif** : les résultats n’entrent ni dans le bilan, ni dans le passeport, ni dans le CV de compétences, ni dans les indicateurs d’impact, ni dans les exports financeurs.
- **Données** : `game_session_players` (pseudo de la partie, score, lien vers le compte et la fiche du joueur, indicateur « essai » : tant que la partie existe), `game_results` (une ligne par participant et par partie : date, jeu, titre du quiz ou thème, nombre de joueurs, rang, score, bonnes réponses / réponses données / temps moyen pour le Quiz ; rôle, issue, manches survécues pour Undercover). **Jamais** le pseudo ni les mots secrets dans `game_results`. États vivants des parties (`game_states`, `game_undercover_games`) : serveur seulement, 24 h (Quiz) et 4 h (Undercover). Journal : identifiants et compteurs seulement (`game_results.recorded`).
- **Base légale** : exécution de la mission d’accompagnement pour l’animation ; intérêt légitime pour le suivi de l’engagement **[à valider par un juriste]**. Le pseudo choisi est visible des autres joueurs de la partie (filtre simple des pseudos : voir `docs/jeux.md`).
- **Destinataires** : le participant (page « Mes jeux », export « Mes données »), ses formateurs (`private.trains_participant`), les administrateurs. **L’organisme de rattachement n’y a pas accès** (choix prudent **[à valider]**).
- **Durée** : résultats conservés **24 mois** après la partie (proposition **[à valider]**), purge par `public.purge_old_game_results(durée)` à planifier ; suppression en cascade avec la fiche du participant ; états de partie expirés purgés par `public.purge_expired_games()`.

### T10. Questionnaire d’accueil du participant (« Formulaire HaPPi »)
- **Finalité** : mieux connaître la personne au début du programme pour personnaliser son accompagnement (questions reprises de l’ancien outil formateur.happicompetence.fr) ; statistiques **agrégées** de l’observatoire des compétences (tranche d’âge, ville), jamais individuelles.
- **Données** (`participant_intakes`, une ligne par personne, écrite par elle seule) : tranche d’âge, situation, ville de résidence (Béziers, villages alentours, autre ville, précision libre), niveau d’études, domaine et établissement, bénévolat et ses domaines, expérience professionnelle et sa description, secteurs qui attirent, ambitions, projet à deux ans, quatre aptitudes auto-déclarées (1 à 5). Téléphone : sur la fiche participant (déjà existant). Journal : seulement « questionnaire rempli » (`participant_intake.completed`), jamais les réponses.
- **Données sensibles** : aucune. Les domaines « Religion / Spiritualité » et « Politique / Citoyenneté » de l’ancien formulaire (art. 9 du RGPD) sont remplacés par « Associatif / Citoyen ».
- **Base légale** : exécution de la mission d’accompagnement ; consentement pour les réponses facultatives **[à valider par un juriste]**. La personne peut passer le questionnaire, le reprendre et modifier ses réponses à tout moment (profil).
- **Destinataires** : la personne (profil, export « Mes données »), ses formateurs (`private.trains_participant`), les administrateurs. **L’organisme de rattachement n’y a pas accès.**
- **Durée** : celle de la fiche participant (suppression en cascade).

### T11. Pistes métiers du bilan (recommandations ROME)
- **Finalité** : proposer, dans le bilan, trois pistes de métiers **à explorer** avec un conseiller (recommandations, jamais une décision ni une évaluation). Profilage au sens de l'art. 4 du RGPD, **sans décision automatisée** (art. 22) : le formateur relit le bilan, peut masquer la section, et le valide.
- **Données utilisées** (calcul sous les droits du formateur, à la création du bilan) : points d'appui déjà dégagés par le moteur d'évaluation (compétences observées), correspondances HAPPI ↔ savoir-être ROME validées par un administrateur, référentiel ROME (données publiques), **secteurs déclarés** au questionnaire d'accueil (T10). Aucune donnée sensible, aucun axe FSE+, ni âge, ni ville, ni situation.
- **Données conservées dans le bilan** : domaines et fiches ROME proposés, savoir-être et compétences HAPPI qui les justifient, origine de la piste (« dans un secteur que vous visez » / « une ouverture » / « d'après vos points d'appui »). **Ni le code ni le libellé des secteurs déclarés ne sont conservés**, car le bilan validé est lisible par l'organisme alors que le questionnaire ne l'est pas. **Point résiduel à arbitrer [juriste / DPO]** : l'étiquette « dans un secteur que vous visez » laisse deviner qu'un secteur proche a été déclaré.
- **Destinataires** : ceux du bilan (formateurs du participant et administrateurs ; participant et organisme rattaché une fois le bilan validé).
- **Information de la personne** : la section explique comment les pistes sont calculées, cite la source et précise qu'elles ne modifient aucun niveau. **À ajouter dans la notice d'information [à valider]**.
- **Durée** : celle du bilan.

### T12. Communication par dessin : indicateurs et comportements relevés
- **Finalité** : support d'**observation et de débriefing** pendant une séance (jeu où un communicant décrit une image que des dessinateurs reproduisent). **Aucun score de ressemblance ni usage évaluatif automatique** : rien n'entre dans le bilan, le passeport, le CV de compétences, l'impact ou les exports financeurs.
- **Données** (`game_draw_observations`, une ligne par participant et par manche pour les indicateurs, une par relevé pour les comportements) : **indicateurs d'activité** (nombre de traits, retours en arrière, effacements, temps actif, délai avant le premier trait, pause maximale, délai d'envoi, part du plan occupée ; pour le communicant : temps de répartition des couleurs, nombre de modifications, durée) ; **comportements relevés par l'animateur** (code court parmi une liste fermée : consigne précise, écoute, reformulation…, tonalité « point fort / à travailler », note libre de 1 000 caractères au plus). Contexte : image, difficulté, mode de questions, numéro de manche. États vivants (`game_draw_games`) : serveur seulement, 4 h. Journal : identifiants et compteurs seulement. **Aucun dessin n'est conservé** une fois l'état vivant expiré.
- **Base légale** : exécution de la mission d'accompagnement ; intérêt légitime pour l'observation pédagogique **[à valider par un juriste]**. Les notes libres sont de la responsabilité de l'animateur : pas de donnée de santé ni de jugement sur la personne (consigne affichée).
- **Destinataires** : l'animateur qui a enregistré, les formateurs du participant (`private.trains_participant`), les administrateurs. **Ni le participant (hors demande d'accès) ni l'organisme de rattachement n'y ont accès** (choix prudent **[à valider]**). Joueurs en mode essai : rien n'est conservé.
- **Durée** : **24 mois** (proposition **[à valider]**), purge par `public.purge_old_game_draw_observations(durée)` à planifier ; états expirés purgés par `public.purge_expired_draw_games()` ; suppression en cascade avec la fiche du participant.
- **Droits** : une demande d'accès doit inclure ces données **[à brancher sur l'export « Mes données » si le juriste le confirme]**.

### T13. HAPPI Leadership : mise en situation de leadership en équipe (jeu de cuisine coopératif)
- **Finalité** : support d'**observation et de débriefing** d'une mise en situation de leadership (jeu local à 2 à 4 joueurs sur le poste de l'animateur, un Chef différent à chaque manche). Les indicateurs sont **descriptifs et calculés par des règles fixes** (aucune IA générative, aucun score de compétence montré dans le jeu) ; **aucun usage évaluatif automatique** : rien n'entre dans le bilan, le passeport, le CV de compétences, l'impact ou les exports financeurs (choix **[à valider]**, voir l'audit d'intégration du jeu, décision D1).
- **Données** :
  - `game_leadership_devices` (poste de jeu appairé par un animateur) : animateur propriétaire, code d'appairage, **empreintes** du code et du jeton (jamais en clair), dates d'appairage, d'expiration, de révocation et de dernière utilisation ;
  - `game_leadership_games` : animateur, poste, code de partie, scénario et versions, dates ;
  - `game_leadership_players` (une ligne par place reliée) : numéro de place, pseudo de la partie (30 caractères au plus), compte et fiche du participant, nature (participant ou essai de l'animateur), empreinte du ticket de connexion, dates ;
  - `game_leadership_events` : événements de jeu horodatés (type, manche, référence de joueur, contenu technique de 8 Ko au plus) ; **ni voix, ni vidéo, ni image, ni texte libre des joueurs** (messages rapides choisis dans une liste fermée) ;
  - `game_leadership_results` (manches où le Chef est un participant HAPPI) : rapport d'indicateurs avec version des règles (`kpi_version`) et qualité des données ;
  - `game_leadership_observations` (grille de l'animateur) : critère, niveau parmi une liste fermée, comportement (200 caractères au plus), commentaire libre (1 000 caractères au plus), auteur du relevé.
  Journal : identifiants et compteurs seulement (poste approuvé ou révoqué, partie créée, lots reçus).
- **Invités** : joueurs sans compte HAPPI, **aucune donnée personnelle côté serveur** (ni place, ni pseudo) ; leurs événements gardent un identifiant local sans lien avec une personne. Joueurs en mode essai (animateur) : ni indicateurs ni relevés conservés.
- **Base légale** : exécution de la mission d'accompagnement ; intérêt légitime pour l'observation pédagogique **[à valider par un juriste]**. Les commentaires libres sont de la responsabilité de l'animateur : pas de donnée de santé ni de jugement sur la personne.
- **Destinataires** : l'animateur propriétaire de la partie, les formateurs du participant (`private.trains_participant`, section « HAPPI Leadership (hors bilan) » de la fiche participant), les administrateurs ; le participant par l'export « Mes données ». **Ni le participant (hors demande d'accès) ni l'organisme de rattachement n'y ont accès** (choix prudent **[à valider]**, décisions D2 et D6).
- **Durée** : parties et tout ce qui en dépend (places, événements, indicateurs, relevés, en cascade) : **24 mois** après la création de la partie (proposition **[à valider]**, décision D7), purge quotidienne par la tâche planifiée `/api/cron/purges` (`public.purge_old_game_leadership()`) ; codes d'appairage jamais approuvés supprimés un jour après leur expiration, postes expirés ou révoqués 7 jours après (`public.purge_expired_leadership_devices()`, même tâche et à chaque demande d'appairage) ; suppression en cascade avec la fiche du participant (places, indicateurs, relevés). Sur le poste de jeu, les sessions sont gardées en fichiers locaux jusqu'à leur envoi (aucune donnée personnelle des invités n'en sort).
- **Droits** : l'export « Mes données » du participant contient une section `happi_leadership` : ses places (pseudo, nature, dates), ses propres actions dans le jeu (les autres joueurs cités y sont remplacés par « autre-joueur »), les indicateurs des manches où il était Chef (champs normalisés) et les relevés de l'animateur à son sujet (sans l'identifiant de l'animateur). Lecture côté serveur pour la seule fiche de la session, ces tables restant fermées au participant dans l'application. Ce qu'il en voit hors demande d'accès reste à décider **[à valider, décision D2]**.

## Mesures de sécurité générales (art. 32)
RLS activée (et forcée sur les tables sensibles) sur toutes les tables ; fonctions `SECURITY DEFINER` à `search_path` vide ; clé de service uniquement côté serveur ; double authentification TOTP, exigible pour les administrateurs et formateurs (`security.mfa_required_staff`, contrôlée en base par `private.mfa_satisfied`) ; limitation de débit ; journal en ajout seul ; codes et mots de passe jamais en clair ; en-têtes de sécurité (`next.config.ts`).
