import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/auth/session';
import { exportLeadership } from '@/lib/jeux/leadership/export';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

/**
 * Export des données personnelles (droit d'accès et de portabilité, RGPD).
 * Lecture avec la session de l'utilisateur : RLS garantit qu'il n'obtient que ses propres données.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  const supabase = await createClient();

  const [profile, participant, notifications, requests, satisfaction] = await Promise.all([
    supabase.from('profiles').select('first_name, last_name, email, phone, role, created_at, terms_accepted_at, privacy_consent_at').eq('id', user.id).single(),
    user.participantId ? supabase.from('participants').select('*').eq('id', user.participantId).single() : Promise.resolve({ data: null }),
    supabase.from('notifications').select('type, title, body, created_at, read_at').order('created_at'),
    supabase.from('data_requests').select('type, status, created_at, processed_at').order('created_at'),
    // Réponses aux enquêtes de satisfaction (RLS : les siennes uniquement).
    supabase
      .from('satisfaction_responses')
      .select('audience, moment, submitted_at, groups ( name ), satisfaction_answers ( value, choice, text_value, satisfaction_questions ( text ) )')
      .order('submitted_at'),
  ]);

  let passport: Record<string, unknown> | null = null;
  if (user.participantId) {
    const id = user.participantId;
    const [memberships, attendance, selfAssessments, evaluations, notes, reports, organizations, outcomes, entryProfiles, gameResults, intake] = await Promise.all([
      supabase.from('group_members').select('status, joined_at, left_at, drop_reason, drop_details, dropped_at, groups ( name, start_date, end_date, programs ( name ) )').eq('participant_id', id),
      supabase.from('attendance').select('status, comment, recorded_at, sessions ( number, scheduled_date )').eq('participant_id', id),
      supabase.from('self_assessments').select('kind, status, comment, started_at, completed_at, self_assessment_answers ( value, comment, questionnaire_questions ( text ) )').eq('participant_id', id),
      supabase
        .from('evaluations')
        .select('validated_at, revision, sessions ( number, scheduled_date ), evaluation_scores ( score, comment, skills ( name, code ) ), evaluation_comments ( kind, body )')
        .eq('participant_id', id),
      supabase.from('participant_session_notes').select('learned, updated_at, sessions ( number )').eq('participant_id', id),
      // Bilans validés (RLS : le participant ne voit jamais les brouillons).
      supabase.from('participant_reports').select('version, finalized_at, data, content').eq('participant_id', id).order('version'),
      supabase.from('participant_organization_history').select('*').eq('participant_id', id),
      supabase.from('participant_outcomes').select('kind, situation, details, observed_on, qualification_obtained, created_at, updated_at, groups ( name )').eq('participant_id', id),
      // Fiches d'entrée FSE+ (RLS : les siennes uniquement).
      supabase.from('participant_entry_profiles').select('*, groups ( name )').eq('participant_id', id),
      // Résultats de jeux d'animation (hors bilan) : pas de pseudo ni de mot secret, seulement mes résultats.
      supabase
        .from('game_results')
        .select('game_type, played_at, title, player_count, rank, score, question_count, answered_count, correct_answers, avg_response_ms, role, outcome, rounds_survived')
        .eq('participant_id', id)
        .order('played_at'),
      // Questionnaire d'accueil (« Formulaire HaPPi », étapes 1 à 5).
      supabase.from('participant_intakes').select('*').eq('participant_id', id).maybeSingle(),
    ]);
    passport = {
      groupes: memberships.data,
      presences: attendance.data,
      auto_evaluations: selfAssessments.data,
      evaluations_validees: evaluations.data,
      carnet: notes.data,
      bilans: reports.data,
      rattachements_organismes: organizations.data,
      situations: outcomes.data,
      fiches_entree: entryProfiles.data,
      jeux_animation: gameResults.data,
      questionnaire_accueil: intake.data,
      // HAPPI Leadership (registre T13) : tables fermées au participant, lues côté serveur pour SA fiche seulement.
      happi_leadership: await exportLeadership(createAdminClient(), id),
    };
  }

  await supabase.rpc('log_event', { p_action: 'export.personal_data' });
  const body = JSON.stringify(
    { exporte_le: new Date().toISOString(), compte: profile.data, fiche_participant: participant.data, passeport: passport, notifications: notifications.data, demandes: requests.data, satisfaction: satisfaction.data },
    null,
    2,
  );
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="happi-mes-donnees-${new Date().toISOString().slice(0, 10)}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
