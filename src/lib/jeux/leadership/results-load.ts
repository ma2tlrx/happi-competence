import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

export type LeadershipKpi = {
  code: string;
  label: string;
  has_value: boolean;
  value: number;
  unit: string;
  confidence: string;
  status: string;
  opportunities: number;
};

export type LeadershipRound = {
  id: string;
  gameId: string;
  roundIndex: number;
  receivedAt: string;
  kpiVersion: string;
  quality: string;
  kpis: LeadershipKpi[];
};

export type LeadershipObservation = { id: string; gameId: string; roundIndex: number; criterion: string; level: string; comment: string; observedAt: string };

export function kpisOf(report: unknown): LeadershipKpi[] {
  const list = (report as { kpis?: unknown })?.kpis;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const k = item as Partial<LeadershipKpi>;
    if (typeof k.code !== 'string' || typeof k.label !== 'string') return [];
    return [
      {
        code: k.code,
        label: k.label,
        has_value: k.has_value === true,
        value: typeof k.value === 'number' ? k.value : 0,
        unit: typeof k.unit === 'string' ? k.unit : '',
        confidence: typeof k.confidence === 'string' ? k.confidence : '',
        status: typeof k.status === 'string' ? k.status : '',
        opportunities: typeof k.opportunities === 'number' ? k.opportunities : 0,
      },
    ];
  });
}

/**
 * Indicateurs et relevés HAPPI Leadership d'un participant, avec la session de l'appelant (RLS : formateurs du
 * participant, animateur de la partie, administrateur ; jamais le participant ni l'organisme). Lu seulement par la
 * fiche participant : aucun bilan, passeport, CV, impact ni export financeur ne lit ces tables.
 */
export async function loadLeadership(
  supabase: SupabaseClient<Database>,
  participantId: string,
): Promise<{ rounds: LeadershipRound[]; observations: LeadershipObservation[] }> {
  const [results, observations] = await Promise.all([
    supabase
      .from('game_leadership_results')
      .select('id, game_id, round_index, received_at, kpi_version, round_quality, report')
      .eq('participant_id', participantId)
      .order('received_at', { ascending: false })
      .limit(50),
    supabase
      .from('game_leadership_observations')
      .select('observation_id, game_id, round_index, criterion, level, comment, observed_at')
      .eq('participant_id', participantId)
      .order('observed_at', { ascending: false })
      .limit(200),
  ]);
  return {
    rounds: (results.data ?? []).map((row) => ({
      id: row.id,
      gameId: row.game_id,
      roundIndex: row.round_index,
      receivedAt: row.received_at,
      kpiVersion: row.kpi_version,
      quality: row.round_quality,
      kpis: kpisOf(row.report),
    })),
    observations: (observations.data ?? []).map((row) => ({
      id: row.observation_id,
      gameId: row.game_id,
      roundIndex: row.round_index,
      criterion: row.criterion,
      level: row.level,
      comment: row.comment,
      observedAt: row.observed_at,
    })),
  };
}
