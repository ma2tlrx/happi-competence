-- ════════════════════════════════════════════════════════════════════════════
-- Jeu « HAPPI Leadership » — lots 2 et 3 : places des joueurs, événements, indicateurs, relevés de l'animateur.
--
-- - game_leadership_players : place d'une partie. Le jeu crée un ticket (QR, 10 min, usage unique) ; le joueur le
--   consomme depuis son téléphone, connecté à HAPPI. Le jeu ne reçoit qu'un `player_ref` aléatoire propre à la partie,
--   jamais participant_id, nom ni e-mail. Serveur seulement.
-- - game_leadership_events : événements bruts envoyés par le jeu (idempotents par event_id). Les joueurs y sont
--   désignés par leur player_ref (ou un identifiant local d'invité, sans lien avec une personne).
-- - game_leadership_results : indicateurs d'une manche (rapport versionné kpi_version), conservés seulement quand le
--   Chef de la manche est un participant HAPPI. AIDE À L'OBSERVATION : hors bilan, hors passeport, hors impact.
-- - game_leadership_observations : grille de l'animateur, par joueur participant.
--
-- Lecture : administrateur, animateur propriétaire de la partie, formateurs du participant (résultats, relevés).
-- Jamais le participant ni l'organisme (décisions D2 et D6 de l'audit, à confirmer par HAPPI). Conservation 24 mois.
-- Envoi différé : chaque partie a un jeton d'envoi (7 jours), limité aux données de cette partie.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.game_leadership_games
  add column upload_token_hash text check (upload_token_hash is null or upload_token_hash ~ '^[0-9a-f]{64}$'),
  add column upload_expires_at timestamptz,
  add column announced_events integer check (announced_events is null or announced_events between 0 and 1000000),
  add constraint game_leadership_games_upload check ((upload_token_hash is null) = (upload_expires_at is null));
create unique index game_leadership_games_upload_idx on public.game_leadership_games (upload_token_hash) where upload_token_hash is not null;

create table public.game_leadership_players (
  id                uuid primary key default gen_random_uuid(),
  game_id           uuid not null references public.game_leadership_games (id) on delete cascade,
  slot              integer not null check (slot between 1 and 4),
  -- Identifiant transmis au jeu, propre à la partie : le lien vers la personne ne quitte jamais le serveur.
  player_ref        uuid not null default gen_random_uuid(),
  ticket_hash       text check (ticket_hash is null or ticket_hash ~ '^[0-9a-f]{64}$'),
  ticket_expires_at timestamptz not null,
  kind              text check (kind is null or kind in ('participant', 'trial')),
  user_id           uuid references public.profiles (id) on delete set null,
  participant_id    uuid references public.participants (id) on delete cascade,
  nickname          text check (nickname is null or char_length(nickname) between 1 and 30),
  claimed_at        timestamptz,
  released_at       timestamptz,
  created_at        timestamptz not null default now(),
  constraint game_leadership_players_claim check (
    (claimed_at is null and kind is null and user_id is null and participant_id is null and nickname is null)
    or (claimed_at is not null and kind is not null and ticket_hash is null)
  ),
  constraint game_leadership_players_kind check (kind is distinct from 'participant' or participant_id is not null)
);
comment on table public.game_leadership_players is
  'Places des parties HAPPI Leadership (ticket QR, joueur HAPPI lié côté serveur seulement). Serveur seulement.';
create unique index game_leadership_players_ref_idx on public.game_leadership_players (player_ref);
create unique index game_leadership_players_ticket_idx on public.game_leadership_players (ticket_hash) where ticket_hash is not null;
create unique index game_leadership_players_slot_idx on public.game_leadership_players (game_id, slot) where released_at is null;
create unique index game_leadership_players_user_idx on public.game_leadership_players (game_id, user_id) where released_at is null and user_id is not null;
create index game_leadership_players_participant_idx on public.game_leadership_players (participant_id);
create index game_leadership_players_user_fk_idx on public.game_leadership_players (user_id);

create table public.game_leadership_events (
  event_id    uuid primary key,
  game_id     uuid not null references public.game_leadership_games (id) on delete cascade,
  round_index integer not null check (round_index between 0 and 19),
  sequence    integer not null check (sequence between 0 and 1000000),
  event_type  text not null check (event_type ~ '^[A-Z][A-Z0-9_]{1,59}$'),
  player_ref  text not null check (player_ref ~ '^[A-Za-z0-9-]{0,40}$'),
  game_time   double precision not null check (game_time between 0 and 86400),
  -- Événement complet tel que le jeu l'a enregistré (format KPI_SPECIFICATION § 2.1), borné en taille.
  payload     jsonb not null check (octet_length(payload::text) <= 8192),
  received_at timestamptz not null default now()
);
comment on table public.game_leadership_events is
  'Événements bruts des parties HAPPI Leadership (identifiants opaques de joueurs). Écrits par le serveur seulement.';
create index game_leadership_events_game_idx on public.game_leadership_events (game_id, round_index, sequence);

create table public.game_leadership_results (
  id             uuid primary key default gen_random_uuid(),
  game_id        uuid not null references public.game_leadership_games (id) on delete cascade,
  round_index    integer not null check (round_index between 0 and 19),
  leader_ref     uuid not null,
  participant_id uuid not null references public.participants (id) on delete cascade,
  kpi_version    text not null check (kpi_version ~ '^kpi-[0-9]+\.[0-9]+$'),
  round_quality  text not null check (round_quality in ('ok', 'degraded')),
  event_count    integer not null check (event_count between 0 and 1000000),
  -- Rapport de manche (indicateurs, confiance, opportunités, notes) : voir KPI_SPECIFICATION du jeu.
  report         jsonb not null check (octet_length(report::text) <= 65536),
  received_at    timestamptz not null default now()
);
comment on table public.game_leadership_results is
  'Indicateurs d''une manche HAPPI Leadership (Chef participant). Aide à l''observation : hors bilan/passeport/impact. Jamais lisible par le participant ni l''organisme. Conservation 24 mois.';
create unique index game_leadership_results_once on public.game_leadership_results (game_id, round_index, kpi_version);
create index game_leadership_results_participant_idx on public.game_leadership_results (participant_id, received_at desc);

create table public.game_leadership_observations (
  observation_id uuid primary key,
  game_id        uuid not null references public.game_leadership_games (id) on delete cascade,
  round_index    integer not null check (round_index between 0 and 19),
  player_ref     uuid not null,
  participant_id uuid not null references public.participants (id) on delete cascade,
  recorded_by    uuid references public.profiles (id) on delete set null,
  role           text not null check (role ~ '^[a-z_]{2,20}$'),
  criterion      text not null check (criterion ~ '^[a-z_]{2,40}$'),
  level          text not null check (level in ('not_observable', 'not_observed', 'rarely', 'often', 'very_often')),
  behaviour      text not null default '' check (char_length(behaviour) <= 200),
  comment        text not null default '' check (char_length(comment) <= 1000),
  observed_at    timestamptz not null,
  received_at    timestamptz not null default now()
);
comment on table public.game_leadership_observations is
  'Grille de l''animateur (HAPPI Leadership). Formateurs du participant et administrateur ; jamais le participant ni l''organisme. Conservation 24 mois.';
create index game_leadership_observations_participant_idx on public.game_leadership_observations (participant_id, observed_at desc);
create index game_leadership_observations_game_idx on public.game_leadership_observations (game_id, round_index);
create index game_leadership_observations_recorded_by_idx on public.game_leadership_observations (recorded_by);

alter table public.game_leadership_players enable row level security;
alter table public.game_leadership_players force row level security;
alter table public.game_leadership_events enable row level security;
alter table public.game_leadership_events force row level security;
alter table public.game_leadership_results enable row level security;
alter table public.game_leadership_results force row level security;
alter table public.game_leadership_observations enable row level security;
alter table public.game_leadership_observations force row level security;

revoke all on public.game_leadership_players from anon, authenticated;
grant all on public.game_leadership_players to service_role;

create policy game_leadership_events_select on public.game_leadership_events for select to authenticated
  using (
    (select private.is_admin())
    or exists (select 1 from public.game_leadership_games g where g.id = game_id and g.owner_id = (select auth.uid()))
  );
revoke all on public.game_leadership_events from anon, authenticated;
grant select on public.game_leadership_events to authenticated;
grant all on public.game_leadership_events to service_role;

create policy game_leadership_results_select on public.game_leadership_results for select to authenticated
  using (
    (select private.is_admin())
    or (select private.trains_participant(participant_id))
    or exists (select 1 from public.game_leadership_games g where g.id = game_id and g.owner_id = (select auth.uid()))
  );
revoke all on public.game_leadership_results from anon, authenticated;
grant select on public.game_leadership_results to authenticated;
grant all on public.game_leadership_results to service_role;

create policy game_leadership_observations_select on public.game_leadership_observations for select to authenticated
  using (
    (select private.is_admin())
    or recorded_by = (select auth.uid())
    or (select private.trains_participant(participant_id))
  );
revoke all on public.game_leadership_observations from anon, authenticated;
grant select on public.game_leadership_observations to authenticated;
grant all on public.game_leadership_observations to service_role;

-- Journal d'activité : identifiants et nombres seulement (jamais de pseudo, de commentaire ni d'empreinte).
create or replace function private.game_leadership_players_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.claimed_at is null and new.claimed_at is not null then
    perform private.audit('game_leadership.player_joined', 'game_leadership', new.game_id::text, null, new.participant_id,
      jsonb_build_object('slot', new.slot, 'kind', new.kind));
  end if;
  return new;
end;
$$;
create trigger game_leadership_players_audit after update on public.game_leadership_players
  for each row execute function private.game_leadership_players_audit();

create or replace function private.game_leadership_batch_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in select game_id, count(*) as n from new_rows group by game_id loop
    perform private.audit('game_leadership.' || tg_argv[0] || '_received', 'game_leadership', r.game_id::text, null, null,
      jsonb_build_object('rows', r.n));
  end loop;
  return null;
end;
$$;
create trigger game_leadership_events_audit after insert on public.game_leadership_events
  referencing new table as new_rows for each statement execute function private.game_leadership_batch_audit('events');
create trigger game_leadership_results_audit after insert on public.game_leadership_results
  referencing new table as new_rows for each statement execute function private.game_leadership_batch_audit('results');
create trigger game_leadership_observations_audit after insert on public.game_leadership_observations
  referencing new table as new_rows for each statement execute function private.game_leadership_batch_audit('observations');

-- Conservation : 24 mois (à valider), à planifier comme les autres purges de jeux. Les parties emportent leurs
-- places, événements, indicateurs et relevés (cascade).
create or replace function public.purge_old_game_leadership(p_retention interval default interval '24 months')
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if (select auth.role()) is distinct from 'service_role' and not private.is_admin() then
    raise exception 'Réservé au serveur.' using errcode = '42501';
  end if;
  if p_retention < interval '1 month' then
    raise exception 'Durée de conservation trop courte.' using errcode = '22023';
  end if;
  with gone as (delete from public.game_leadership_games where created_at < now() - p_retention returning 1)
  select count(*) into v_count from gone;
  return v_count;
end;
$$;
revoke all on function public.purge_old_game_leadership(interval) from public, anon, authenticated;
grant execute on function public.purge_old_game_leadership(interval) to service_role;
