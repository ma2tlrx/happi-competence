import { join } from 'node:path';

import { Document, Image, Page, Text, View } from '@react-pdf/renderer';
import type { Style } from '@react-pdf/stylesheet';
import type { ReactNode } from 'react';

import { effectiveCareerPaths, type CareerPath } from '@/lib/career-paths/model';
import { writingMention } from '@/lib/report/ai-disclosure';
import { careerPathsView, isAdjusted, sourceLine } from '@/lib/report/career-paths-copy';
import type { ReportContent } from '@/lib/report/content';
import type { ReportData, ReportFramework, ReportSkill } from '@/lib/report/model';
import { clip, explainSkill, SELF_GAP_LABELS, SELF_GAP_SHORT, selfGap, type SelfGap } from '@/lib/report/skill-explanations';
import { formatDate } from '@/lib/utils';

import { LevelMeter } from './charts';
import type { ReportDocumentProps } from './report-document';
import { C, PAGE, registerReportFonts, s } from './theme';

/**
 * Synthèse du bilan HAPPI : CINQ pages fixes, jamais plus.
 *   1. L'essentiel : qui, quoi, synthèse, lecture des résultats face à l'auto-évaluation.
 *   2. Compétences transversales : chaque compétence expliquée, auto-évaluation et niveau observé.
 *   3. Habiletés socio-cognitives : idem.
 *   4. Points d'appui, marges de progression, trois recommandations.
 *   5. Pistes métiers adaptées au parcours, conclusion, méthode et limites.
 * Chaque page est insécable (`wrap={false}`) et chaque texte est raccourci à une longueur
 * qui tient dans sa place : un texte trop long est coupé proprement, il ne crée pas de page.
 */

const TO_WRITE = 'À rédiger.';

/** Longueurs maximales affichées (caractères). */
export const SYNTHESIS_LIMITS = {
  summary: 900,
  frameworkReading: 420,
  skillComment: 210,
  recommendation: 190,
  conclusion: 560,
  closing: 220,
  limits: 300,
} as const;

const FRAME = { top: 54, bottom: 50, content: PAGE.height - 54 - 50 - 2 };

function Frame({ data, meta, page, children }: { data: ReportData; meta: ReportDocumentProps['meta']; page: number; children: ReactNode }) {
  return (
    <Page size="A4" style={[s.page, { paddingTop: FRAME.top, paddingBottom: FRAME.bottom, fontSize: 9 }]}>
      <View style={[s.header, { top: 22 }]} fixed>
        <Text>
          HAPPI · Synthèse du bilan{meta.status === 'draft' ? '  ' : ''}
          {meta.status === 'draft' ? <Text style={s.draft}>BROUILLON</Text> : null}
        </Text>
        <Text>
          {data.participant.firstName} {data.participant.lastName}
        </Text>
      </View>
      {/* Hauteur fixe, contenu insécable et rogné : une page de synthèse ne déborde jamais sur une sixième. */}
      <View style={{ height: FRAME.content, overflow: 'hidden' }} wrap={false}>
        {children}
      </View>
      <View style={[s.footer, { bottom: 22 }]} fixed>
        <Text>
          Version {meta.version} · {meta.status === 'final' ? `validée le ${formatDate(meta.finalizedAt)}` : 'non validée'} · Document personnel et confidentiel
        </Text>
        <Text>{page} / 5</Text>
      </View>
    </Page>
  );
}

function Title({ kicker, title, lead }: { kicker: string; title: string; lead?: string }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={s.kicker}>{kicker}</Text>
      <Text style={[s.h1, { fontSize: 18 }]}>{title}</Text>
      {lead ? <Text style={[s.small, { marginTop: 4, maxWidth: 470 }]}>{lead}</Text> : null}
    </View>
  );
}

function Text9({ children, style }: { children: ReactNode; style?: Style }) {
  return <Text style={[{ fontSize: 9, lineHeight: 1.45 }, style ?? {}]}>{children}</Text>;
}

function Written({ text, max, style }: { text: string | null | undefined; max: number; style?: Style }) {
  const value = clip(text, max);
  return value ? <Text9 style={style}>{value}</Text9> : <Text9 style={{ ...s.placeholder, ...style }}>{TO_WRITE}</Text9>;
}

const GAP_COLORS: Record<SelfGap, { bg: string; fg: string }> = {
  above: { bg: C.petrol100, fg: C.petrol },
  close: { bg: C.paper, fg: C.muted },
  below: { bg: C.orange100, fg: C.orange700 },
  not_observed: { bg: C.white, fg: C.subtle },
  no_self: { bg: C.white, fg: C.subtle },
};

function gapCounts(framework: ReportFramework) {
  const counts: Record<SelfGap, number> = {
    above: 0,
    close: 0,
    below: 0,
    not_observed: 0,
    no_self: 0,
  };
  for (const skill of framework.skills) counts[selfGap(skill)] += 1;
  return counts;
}

function skillByCode(data: ReportData, code: string) {
  for (const framework of data.frameworks) {
    const skill = framework.skills.find((item) => item.code === code);
    if (skill) return { skill, framework };
  }
  return null;
}

// ── Page 1 : l'essentiel ─────────────────────────────────────────────────────
function Essentials({ data, content, meta, root, structure }: { data: ReportData; content: ReportContent | null; meta: ReportDocumentProps['meta']; root: string; structure: string | null }) {
  const facts: [string, string][] = [
    ['Programme', data.program ? `${data.program.name}${data.group ? ` · ${data.group.name}` : ''}` : 'Aucun groupe actif'],
    ['Structure', structure ?? 'Non renseignée'],
    ['Sessions suivies', `${data.counts.sessionsAttended} sur ${data.counts.sessionsPlanned} · ${data.counts.sessionsEvaluated} évaluée${data.counts.sessionsEvaluated > 1 ? 's' : ''}`],
    ['Date du bilan', formatDate(meta.status === 'final' ? meta.finalizedAt : data.generatedAt)],
  ];
  const mention = writingMention(meta.contentSource);
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
        }}
      >
        <View style={{ flex: 1 }}>
          <Text style={s.kicker}>BILAN DES COMPÉTENCES · SYNTHÈSE</Text>
          <Text style={[s.h1, { fontSize: 24 }]}>
            {data.participant.firstName} {data.participant.lastName}
          </Text>
        </View>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- composant PDF, pas d'attribut alt */}
        <Image src={join(root, 'public', 'brand', 'happi-logotype-petrole.png')} style={{ width: 74, height: 28 }} />
      </View>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          marginTop: 10,
          borderTopWidth: 0.75,
          borderTopColor: C.line,
        }}
      >
        {facts.map(([label, value]) => (
          <View
            key={label}
            style={{
              width: '50%',
              paddingVertical: 4,
              paddingRight: 8,
              borderBottomWidth: 0.75,
              borderBottomColor: C.line,
            }}
          >
            <Text style={s.label}>{label}</Text>
            <Text style={{ fontSize: 9, fontWeight: 500 }}>{value}</Text>
          </View>
        ))}
      </View>

      <Text style={[s.h2, { marginTop: 14, marginBottom: 4 }]}>En bref</Text>
      <Written text={content?.profile.summary || content?.introduction} max={SYNTHESIS_LIMITS.summary} />

      <Text style={[s.h2, { marginTop: 14, marginBottom: 2 }]}>Vos résultats face à votre auto-évaluation</Text>
      <Text style={[s.small, { marginBottom: 6 }]}>
        Au début du programme, vous avez estimé vous-même votre niveau. Les formateurs ont ensuite observé ce que vous faisiez pendant les sessions. Voici comment les deux se rejoignent, compétence
        par compétence (détail pages 2 et 3).
      </Text>
      <View style={{ flexDirection: 'row' }}>
        {data.frameworks.map((framework, index) => {
          const counts = gapCounts(framework);
          const reading = content?.frameworks.find((item) => item.code === framework.code)?.summary;
          return (
            <View key={framework.code} style={[s.panel, { flex: 1, marginLeft: index ? 10 : 0, padding: 10 }]}>
              <Text style={s.h3}>{framework.name}</Text>
              <Text style={[s.small, { marginBottom: 6 }]}>
                {framework.observedCount} compétence
                {framework.observedCount > 1 ? 's' : ''} observée
                {framework.observedCount > 1 ? 's' : ''} sur {framework.totalCount}
              </Text>
              {framework.selfComparable ? (
                (['above', 'close', 'below'] as const).map((gap) => (
                  <View
                    key={gap}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      marginBottom: 3,
                    }}
                  >
                    <Text
                      style={{
                        width: 22,
                        fontFamily: 'Poppins',
                        fontWeight: 600,
                        fontSize: 12,
                        color: GAP_COLORS[gap].fg,
                      }}
                    >
                      {counts[gap]}
                    </Text>
                    <Text style={{ fontSize: 8.5 }}>{SELF_GAP_LABELS[gap].toLowerCase()}</Text>
                  </View>
                ))
              ) : (
                <Text style={[s.small, s.placeholder]}>L’auto-évaluation ne porte pas sur ce référentiel (ou n’a pas été complétée).</Text>
              )}
              <View style={{ marginTop: 6 }}>
                <Written text={reading} max={SYNTHESIS_LIMITS.frameworkReading} style={{ fontSize: 8.5 }} />
              </View>
            </View>
          );
        })}
      </View>
      <View style={[s.box, { marginTop: 12, padding: 10 }]}>
        <Text style={[s.small, { color: C.ink }]}>
          Comment lire ce bilan : les niveaux sont attribués par les formateurs à partir de situations vécues en groupe (jeux, débats, débriefings). Une compétence observée une seule fois est un
          premier repère à confirmer ; une compétence non observée n’est pas un niveau faible.
          {mention ? ` ${mention}.` : ''}
        </Text>
      </View>
    </>
  );
}

// ── Pages 2 et 3 : chaque compétence ─────────────────────────────────────────
function SkillRow({ skill, framework }: { skill: ReportSkill; framework: ReportFramework }) {
  const gap = selfGap(skill);
  const colors = GAP_COLORS[gap];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 2.4,
        borderBottomWidth: 0.5,
        borderBottomColor: C.line,
      }}
    >
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text style={{ fontSize: 8.6, lineHeight: 1.3 }}>
          <Text
            style={{
              fontWeight: 700,
              color: skill.status === 'not_observed' ? C.muted : C.ink,
            }}
          >
            {skill.name}
          </Text>
          <Text style={{ color: C.muted }}> — {clip(explainSkill(skill), 115)}</Text>
        </Text>
      </View>
      <Text
        style={{
          width: 72,
          fontSize: 7.8,
          color: skill.self ? C.orange700 : C.subtle,
        }}
      >
        {skill.self?.label ?? '—'}
      </Text>
      <View style={{ width: 96 }}>
        <LevelMeter value={skill.levelValue} min={framework.scaleMin} max={framework.scaleMax} width={70} height={5} />
        <Text
          style={{
            fontSize: 7.8,
            marginTop: 1.5,
            color: skill.levelLabel ? C.ink : C.subtle,
          }}
        >
          {skill.levelLabel ?? 'Non observée'}
          {skill.status === 'single' ? ' · à confirmer' : ''}
        </Text>
      </View>
      <Text
        style={{
          width: 78,
          fontSize: 7.4,
          textAlign: 'center',
          paddingVertical: 2,
          borderRadius: 6,
          backgroundColor: colors.bg,
          color: colors.fg,
        }}
      >
        {SELF_GAP_SHORT[gap]}
      </Text>
    </View>
  );
}

function FrameworkPage({ framework, number }: { framework: ReportFramework; number: string }) {
  return (
    <>
      <Title
        kicker={`${number} · CHAQUE COMPÉTENCE EXPLIQUÉE`}
        title={framework.name}
        lead={`Échelle des formateurs, du premier au plus haut niveau : ${framework.levels.map((level) => level.label).join(' · ')}.${framework.isProvisional ? ` Référentiel provisoire (${framework.versionLabel}).` : ''} « Votre avis » : votre auto-évaluation du début de programme. Dernière colonne : le niveau observé est-il au-dessus, proche ou en dessous de votre avis ?`}
      />
      <View
        style={{
          flexDirection: 'row',
          borderBottomWidth: 1,
          borderBottomColor: C.petrol,
          paddingBottom: 3,
        }}
      >
        <Text style={[s.label, { flex: 1 }]}>Compétence et ce qu’elle veut dire</Text>
        <Text style={[s.label, { width: 72 }]}>Votre avis</Text>
        <Text style={[s.label, { width: 96 }]}>Observé</Text>
        <Text style={[s.label, { width: 78, textAlign: 'center' }]}>Observé / avis</Text>
      </View>
      {framework.skills.map((skill) => (
        <SkillRow key={skill.code} skill={skill} framework={framework} />
      ))}
    </>
  );
}

// ── Page 4 : points d'appui, progression, recommandations ────────────────────
function SkillNotes({ data, content, codes, title, empty }: { data: ReportData; content: ReportContent | null; codes: string[]; title: string; empty: string }) {
  const items = codes
    .map((code) => skillByCode(data, code))
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 4);
  return (
    <View style={{ flex: 1 }}>
      <Text style={[s.h3, { marginBottom: 4 }]}>{title}</Text>
      {items.length === 0 ? <Text9 style={s.placeholder}>{empty}</Text9> : null}
      {items.map(({ skill }) => {
        const note = content?.skills.find((item) => item.code === skill.code);
        const text = note?.observed || note?.strengths || note?.progress;
        return (
          <View key={skill.code} style={{ marginBottom: 6 }}>
            <Text style={{ fontSize: 9, fontWeight: 700 }}>
              {skill.name}
              <Text style={{ fontWeight: 400, color: C.muted }}>
                {' '}
                · {skill.levelLabel}
                {skill.status === 'single' ? ' (à confirmer)' : ''}
              </Text>
            </Text>
            {text ? <Text style={{ fontSize: 8.4, lineHeight: 1.4, color: C.ink }}>{clip(text, SYNTHESIS_LIMITS.skillComment)}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

function Strengths({ data, content }: { data: ReportData; content: ReportContent | null }) {
  const strengths = data.frameworks.flatMap((framework) => (framework.highlights.insufficient ? [] : framework.highlights.strengths));
  const toDevelop = data.frameworks.flatMap((framework) => (framework.highlights.insufficient ? [] : framework.highlights.toDevelop));
  const recommendations = (content?.recommendations ?? []).slice(0, 3);
  return (
    <>
      <Title kicker="04 · CE QUI RESSORT" title="Vos points d’appui et vos marges de progression" />
      <View style={{ flexDirection: 'row' }}>
        <SkillNotes data={data} content={content} codes={strengths.slice(0, 4)} title="Points d’appui" empty="Pas encore assez d’observations pour les dégager." />
        <View style={{ width: 16 }} />
        <SkillNotes data={data} content={content} codes={toDevelop.slice(0, 4)} title="À développer" empty="Niveaux proches : aucune compétence ne se détache vers le bas." />
      </View>
      <Text style={[s.h2, { marginTop: 12 }]}>Trois recommandations</Text>
      {recommendations.length === 0 ? <Text9 style={s.placeholder}>{TO_WRITE}</Text9> : null}
      {recommendations.map((item, index) => {
        const found = skillByCode(data, item.skillCode);
        return (
          <View key={index} style={[s.panel, { marginBottom: 8, padding: 10, flexDirection: 'row' }]}>
            <Text
              style={{
                width: 24,
                fontFamily: 'Poppins',
                fontWeight: 600,
                fontSize: 16,
                color: C.orange,
              }}
            >
              {index + 1}
            </Text>
            <View style={{ flex: 1 }}>
              <Text style={s.h3}>{found?.skill.name ?? item.skillCode}</Text>
              <Text style={{ fontSize: 8.8, lineHeight: 1.4, marginTop: 2 }}>
                <Text style={{ fontWeight: 700 }}>Action : </Text>
                {clip(item.action || item.exercise, SYNTHESIS_LIMITS.recommendation)}
              </Text>
              {item.goal ? (
                <Text style={{ fontSize: 8.8, lineHeight: 1.4, marginTop: 2 }}>
                  <Text style={{ fontWeight: 700 }}>Objectif : </Text>
                  {clip(item.goal, SYNTHESIS_LIMITS.recommendation)}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </>
  );
}

// ── Page 5 : métiers, conclusion, méthode ────────────────────────────────────
function CareerBlock({ path }: { path: CareerPath }) {
  return (
    <View
      style={{
        flex: 1,
        borderTopWidth: 1.5,
        borderTopColor: path.basis === 'opening' ? C.orange : C.petrol,
        paddingTop: 6,
        paddingRight: 8,
      }}
    >
      <Text style={s.label}>{clip(path.domain.label, 60)}</Text>
      <Text style={[s.h3, { fontSize: 10, marginTop: 2 }]}>{clip(path.subdomain.label, 70)}</Text>
      {path.examples.length ? (
        <Text style={{ fontSize: 8.4, lineHeight: 1.4, marginTop: 4 }}>
          <Text style={{ fontWeight: 700 }}>Par exemple : </Text>
          {path.examples.map((example) => clip(example, 60)).join(' ; ')}
        </Text>
      ) : null}
      {path.anchors.length ? (
        <Text style={{ fontSize: 8, lineHeight: 1.4, marginTop: 4, color: C.muted }}>
          Vous en rapprochent : {clip([...new Set(path.anchors.flatMap((anchor) => anchor.happiSkills))].join(', '), 110)}
        </Text>
      ) : null}
    </View>
  );
}

function Closing({ data, content, meta, review }: { data: ReportData; content: ReportContent | null; meta: ReportDocumentProps['meta']; review: boolean }) {
  const view = careerPathsView(data.careerPaths, { hidden: false, review });
  const adapted = data.careerPaths?.adapted;
  return (
    <>
      <Title
        kicker="05 · ET APRÈS ?"
        title="Des métiers à explorer"
        lead={`Des familles de métiers où vos points d’appui comptent${adapted ? ', choisies parmi celles accessibles avec votre niveau d’études et votre expérience (directement ou après une formation courte)' : ''}. Ce sont des pistes à discuter avec votre conseiller, pas une orientation imposée.`}
      />
      {view.kind === 'paths' ? (
        <>
          <View style={{ flexDirection: 'row' }}>
            {view.paths.map((path) => (
              <CareerBlock key={`${path.subdomain.code}-${path.ficheCode}`} path={path} />
            ))}
          </View>
          <Text style={[s.small, { fontSize: 7, marginTop: 4 }]}>{clip(sourceLine(data.careerPaths!.source, isAdjusted(view.paths)), 220)}</Text>
        </>
      ) : view.kind === 'unavailable' ? (
        <View style={s.box}>
          <Text9>{view.message}</Text9>
        </View>
      ) : (
        <Text9 style={s.placeholder}>Aucune piste métier n’est proposée dans ce bilan.</Text9>
      )}

      <Text style={[s.h2, { marginTop: 14 }]}>Pour conclure</Text>
      <Written text={content?.conclusion} max={SYNTHESIS_LIMITS.conclusion} />
      <View
        style={{
          backgroundColor: C.petrol,
          borderRadius: 4,
          padding: 12,
          marginTop: 10,
        }}
      >
        <Text
          style={{
            color: C.white,
            fontFamily: 'Poppins',
            fontWeight: 500,
            fontSize: 11,
            lineHeight: 1.4,
          }}
        >
          {clip(content?.closing, SYNTHESIS_LIMITS.closing) || TO_WRITE}
        </Text>
        <Text style={{ color: C.petrol200, fontSize: 7.5, marginTop: 6 }}>HAPPI · L’avenir se joue ici.</Text>
      </View>

      <View style={{ flexGrow: 1 }} />
      <View style={{ borderTopWidth: 0.5, borderTopColor: C.line, paddingTop: 6 }}>
        <Text style={[s.label, { marginBottom: 2 }]}>Méthode et limites</Text>
        <Text style={[s.small, { fontSize: 7.2 }]}>
          {data.counts.observations} observations de formateurs, issues de {data.counts.sessionsEvaluated} session
          {data.counts.sessionsEvaluated > 1 ? 's' : ''} évaluée
          {data.counts.sessionsEvaluated > 1 ? 's' : ''}. Chaque niveau est attribué par un formateur sur l’échelle du référentiel ; les deux référentiels ont des échelles différentes et ne
          s’additionnent pas. L’auto-évaluation exprime votre perception, pas une mesure. {clip(content?.limits, SYNTHESIS_LIMITS.limits)} Ce bilan n’est ni un diagnostic psychologique, ni une
          décision sur votre aptitude professionnelle. {writingMention(meta.contentSource) ? `${writingMention(meta.contentSource)}.` : ''} Règles {data.engineVersion}.
        </Text>
      </View>
    </>
  );
}

export function SynthesisDocument({ data: stored, content, options, meta, root = process.cwd() }: Omit<ReportDocumentProps, 'easyRead'>) {
  // Pistes présentées : recommandations du moteur, sauf celles remplacées par le formateur.
  const data: ReportData = { ...stored, careerPaths: effectiveCareerPaths(stored.careerPaths, options.careerPathChoices) };
  registerReportFonts(root);
  const ct = data.frameworks.find((framework) => framework.code === 'transversal') ?? data.frameworks[0];
  const hbs = data.frameworks.find((framework) => framework.code === 'sociocognitive') ?? data.frameworks.find((framework) => framework !== ct);
  return (
    <Document title={`Synthèse du bilan — ${data.participant.firstName} ${data.participant.lastName}`} author="HAPPI Compétence" subject="Synthèse du bilan des compétences HAPPI" language="fr-FR">
      <Frame data={data} meta={meta} page={1}>
        <Essentials data={data} content={content} meta={meta} root={root} structure={options.structureName || data.organization} />
      </Frame>
      <Frame data={data} meta={meta} page={2}>
        {ct ? <FrameworkPage framework={ct} number="02" /> : <Text9 style={s.placeholder}>Aucun référentiel.</Text9>}
      </Frame>
      <Frame data={data} meta={meta} page={3}>
        {hbs ? <FrameworkPage framework={hbs} number="03" /> : <Text9 style={s.placeholder}>Aucun second référentiel.</Text9>}
      </Frame>
      <Frame data={data} meta={meta} page={4}>
        <Strengths data={data} content={content} />
      </Frame>
      <Frame data={data} meta={meta} page={5}>
        <Closing data={data} content={content} meta={meta} review={meta.status === 'draft'} />
      </Frame>
    </Document>
  );
}
