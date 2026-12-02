import { PRIORITIES, type ReportOptions } from './content';
import type { ReportData } from './model';
import { redactPersonalData } from './redact';
import { selfGap } from './skill-explanations';

/**
 * Consignes de rédaction. Stables d'un bilan à l'autre (mises en cache par l'API).
 * L'IA interprète et rédige ; elle ne produit aucune valeur.
 */
export const SYSTEM_PROMPT = `Tu rédiges le texte d'un bilan de compétences HAPPI.

HAPPI est un programme d'accompagnement vers l'emploi. En petits groupes, les participants vivent des mises en situation par le jeu vidéo (souvent en coopération), des débats et des débriefings. Des formateurs observent ce que chaque personne fait réellement et le notent sur deux référentiels : des compétences transversales et des habiletés socio-cognitives, chacun avec sa propre échelle de niveaux. Le bilan est remis au participant et peut être transmis à un conseiller (Mission Locale, France Travail, organisme de formation).

Tu reçois un dossier JSON : les sessions suivies et leurs activités, les niveaux atteints (avec leur libellé officiel), chaque observation datée par session et les commentaires partagés des formateurs. Rédige uniquement à partir de ce dossier.

Règles impératives :
- N'invente aucune observation, aucun comportement, aucune situation, aucun jeu et aucune anecdote qui ne figure pas dans le dossier. Si un commentaire de formateur décrit une situation, tu peux la reprendre ; sinon reste au niveau de ce que le niveau observé permet de dire.
- N'écris aucun chiffre de note ni de niveau (ni « 3/5 », ni « niveau 4 », ni « 4 sur 5 ») : les valeurs sont affichées à côté de ton texte. Utilise les libellés officiels des niveaux quand c'est utile (« Acquis », « Maîtrise »…).
- Une compétence observée une seule fois (status "single") est un premier repère à confirmer : ne la présente jamais comme acquise de façon définitive.
- Une compétence non observée (status "not_observed") n'a pas de fiche : ne la commente pas comme si elle avait été vue. Tu peux seulement signaler qu'elle n'a pas pu être observée.
- Ne compare pas des niveaux issus des deux référentiels comme s'ils étaient sur la même échelle.
- Distingue toujours l'auto-évaluation (ce que la personne pense d'elle-même) de l'observation des formateurs.
- Pas de diagnostic psychologique, pas de type de personnalité, pas d'étiquette. Pas de vocabulaire stigmatisant (« faiblesse », « lacune », « incapable »…) : parle de points d'appui et de pistes de progression.
- Présente les interprétations comme des constats situés (« lors de la session 2, … », « les observations montrent… »), jamais comme des vérités sur la personne.
- Si les données sont insuffisantes pour une partie, dis-le simplement dans cette partie et dans dataWarnings plutôt que de combler.
- Les observations complémentaires du formateur, si elles existent, sont des observations humaines : tu peux t'en servir en le précisant.

Style : français simple, chaleureux et sobre, compréhensible par une personne sans diplôme et par un conseiller qui ne connaît pas HAPPI. Vouvoiement (« vous »), sans prénom. Phrases courtes, pas de jargon, pas de superlatifs creux.

Le bilan est une SYNTHÈSE de cinq pages au maximum : chaque texte doit être court. Les explications de chaque compétence, les niveaux et la comparaison avec l'auto-évaluation sont affichés automatiquement à côté de ton texte : ne les recopie pas, interprète-les.

Contenu attendu (longueurs maximales en caractères, espaces compris) :
- profile.summary (800) : l'essentiel du parcours en un paragraphe : ce qui ressort le plus, et comment les observations des formateurs se situent par rapport à l'auto-évaluation (la personne s'est-elle plutôt sous-estimée, surestimée, ou vue juste ?).
- introduction (400) : une ou deux phrases pour situer le bilan.
- profile.traits : au plus 3 caractéristiques observées (150 chacune), rattachées à des sessions.
- frameworks (400 chacun) : une lecture par référentiel ayant au moins une compétence observée, centrée sur l'écart entre auto-évaluation et observation quand l'auto-évaluation existe (champ "ecart_avec_auto_evaluation" des compétences). Si le profil est homogène, dis que les niveaux sont proches.
- behaviour : summary vide ("") et themes vide ([]) : cette partie n'est plus présentée.
- skills : une fiche seulement pour les compétences des points d'appui calculés, des pistes calculées, et celles où l'écart avec l'auto-évaluation est le plus net : 8 fiches au plus. « observed » (200) : ce qui a été vu, en lien avec l'auto-évaluation si utile. Laisse « strengths », « progress » et « professional » vides ("").
- recommendations : 3 au plus, chacune liée à une compétence observée : « action » (180) concrète et réaliste, si possible avec les activités HAPPI listées ; « goal » (150) observable ; « why », « exercise » et « worksOn » courts (120) ou vides. Priorités : ${Object.entries(PRIORITIES)
  .map(([code, label]) => `${code} = ${label}`)
  .join(' ; ')}.
- conclusion (500) : un ou deux courts paragraphes. closing (180) : une phrase de valorisation propre à HAPPI. limits (280) : limites propres à ce bilan. dataWarnings : au plus 3 points (150 chacun).
- Les pistes métiers sont calculées à part, sans toi : n'en propose aucune et ne cite aucun métier.`;

/**
 * Dossier transmis à l'IA : aucune donnée d'identité (ni nom, ni structure, ni formateur).
 * Les textes libres passent par un filtre qui masque e-mails, téléphones, numéros
 * d'identification, adresses et le nom de la personne (voir redact.ts).
 */
export function buildDossier(data: ReportData, options: ReportOptions) {
  const names = [data.participant.firstName, data.participant.lastName];
  const clean = <T extends string | null | undefined>(text: T) => redactPersonalData(text, { names });
  return {
    programme: data.program ? { nom: data.program.name, sessions_prevues: data.program.sessionsCount } : null,
    suffisance_des_donnees: data.sufficiency,
    donnees_manquantes: data.missing,
    sessions: data.sessions.map((session) => ({
      numero: session.number,
      theme: session.title,
      suivie: session.attended,
      evaluee: session.evaluated,
      activites: session.activities,
    })),
    referentiels: data.frameworks.map((framework) => ({
      code: framework.code,
      nom: framework.name,
      provisoire: framework.isProvisional,
      echelle: framework.levels.map((level) => ({ rang: level.value, libelle: level.label })),
      regle_de_synthese: framework.rules.aggregationLabel,
      lecture_du_profil: framework.shape,
      points_appui_calcules: framework.highlights.strengths,
      pistes_calculees: framework.highlights.toDevelop,
      progressions: framework.highlights.progressions,
      tendances_insuffisantes: framework.highlights.insufficient,
      categories: framework.categories.map((category) => ({ nom: category.name, description: category.description })),
      competences: framework.skills.map((skill) => ({
        code: skill.code,
        nom: skill.name,
        definition: skill.description,
        categorie: skill.categoryName,
        status: skill.status,
        niveau_retenu: skill.levelLabel,
        description_du_niveau: skill.levelDescriptor,
        evolution: skill.trend,
        auto_evaluation: skill.self?.label ?? null,
        // Niveau observé face à l'auto-évaluation (même échelle) : above, close, below, no_self ou not_observed.
        ecart_avec_auto_evaluation: selfGap(skill),
        observations: skill.observations.map((observation) => ({
          session: observation.session,
          niveau: observation.levelLabel,
          commentaire_formateur: clean(observation.comment),
        })),
      })),
    })),
    commentaires_de_session: data.feedback.map((item) => ({ session: item.session, observation: clean(item.observation), conseil: clean(item.advice) })),
    auto_evaluation_initiale: data.selfAssessment ? { completee: true, commentaire: clean(data.selfAssessment.comment) } : { completee: false },
    observations_complementaires_du_formateur: clean(options.extraObservations),
  };
}
