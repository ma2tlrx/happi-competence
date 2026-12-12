import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

import { maskOtherPlayers } from './export-mask';
import { kpisOf } from './results-load';

const EVENT_PAGE = 1000;
const MAX_EVENTS = 50_000;

/**
 * Données HAPPI Leadership d'un participant pour l'export « Mes données » (droit d'accès, registre T13).
 * Ces tables ne sont pas lisibles par le participant (RLS) : lecture avec la clé de service, **uniquement pour
 * l'identifiant de participant de la session serveur** (jamais un identifiant reçu du client). Contenu :
 * - ses places (pseudo, nature, dates, partie) ;
 * - ses propres actions dans le jeu, les autres joueurs cités étant masqués ;
 * - les indicateurs des manches où il était Chef (champs normalisés seulement) ;
 * - les relevés de l'animateur à son sujet (sans l'identifiant de l'animateur).
 * Jamais les empreintes de tickets ou de jetons, ni les données des autres joueurs.
 */
export async function exportLeadership(admin: SupabaseClient<Database>, participantId: string) {
  const [players, results, observations] = await Promise.all([
    admin
      .from('game_leadership_players')
      .select('game_id, slot, player_ref, nickname, kind, claimed_at, released_at, game_leadership_games ( created_at, finished_at, scenario_id, scenario_version )')
      .eq('participant_id', participantId)
      .order('claimed_at'),
    admin
      .from('game_leadership_results')
      .select('game_id, round_index, kpi_version, round_quality, event_count, report, received_at')
      .eq('participant_id', participantId)
      .order('received_at'),
    admin
      .from('game_leadership_observations')
      .select('game_id, round_index, role, criterion, level, behaviour, comment, observed_at')
      .eq('participant_id', participantId)
      .order('observed_at'),
  ]);
  for (const read of [players, results, observations]) if (read.error) throw new Error('Lecture des données HAPPI Leadership impossible.');

  const places = players.data ?? [];
  const actions: Array<Record<string, unknown>> = [];
  for (const place of places) {
    for (let from = 0; from < MAX_EVENTS; from += EVENT_PAGE) {
      const page = await admin
        .from('game_leadership_events')
        .select('round_index, sequence, event_type, game_time, payload, received_at')
        .eq('game_id', place.game_id)
        .eq('player_ref', place.player_ref)
        .order('round_index')
        .order('sequence')
        .range(from, from + EVENT_PAGE - 1);
      if (page.error) throw new Error('Lecture des données HAPPI Leadership impossible.');
      for (const event of page.data ?? []) {
        actions.push({ partie: place.game_id, ...event, payload: maskOtherPlayers(event.payload, place.player_ref) });
      }
      if ((page.data ?? []).length < EVENT_PAGE) break;
    }
  }

  return {
    places: places.map((p) => ({
      partie: p.game_id,
      place: p.slot,
      pseudo: p.nickname,
      nature: p.kind,
      connecte_le: p.claimed_at,
      quitte_le: p.released_at,
      partie_creee_le: p.game_leadership_games?.created_at ?? null,
      partie_terminee_le: p.game_leadership_games?.finished_at ?? null,
      scenario: p.game_leadership_games ? `${p.game_leadership_games.scenario_id} ${p.game_leadership_games.scenario_version}` : null,
    })),
    actions,
    indicateurs_manches_chef: (results.data ?? []).map((r) => ({
      partie: r.game_id,
      manche: r.round_index,
      version_indicateurs: r.kpi_version,
      qualite_des_donnees: r.round_quality,
      evenements_analyses: r.event_count,
      recu_le: r.received_at,
      indicateurs: kpisOf(r.report),
    })),
    releves_animateur: (observations.data ?? []).map((o) => ({
      partie: o.game_id,
      manche: o.round_index,
      role: o.role,
      critere: o.criterion,
      niveau: o.level,
      comportement: o.behaviour,
      commentaire: o.comment,
      observe_le: o.observed_at,
    })),
  };
}
