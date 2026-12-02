-- ════════════════════════════════════════════════════════════════════════════
-- Jeu « Communication par dessin »
--
-- - game_draw_games : état vivant d'une partie (image de référence comprise). Serveur seulement, durée de vie 4 h.
-- - game_draw_observations : indicateurs (KPI) de chaque manche et comportements relevés par l'animateur pendant la
--   partie. AIDE À L'OBSERVATION ET AU DÉBRIEFING : aucun score, hors bilan, hors passeport, hors impact. Lisible par
--   l'animateur qui l'a enregistré, les formateurs du participant et l'administrateur — jamais par le participant
--   ni l'organisme. Écrit par le serveur seulement. Conservation : 24 mois.
-- ════════════════════════════════════════════════════════════════════════════

create table public.game_draw_games (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  code       text not null check (code ~ '^[A-Z2-9]{6}$'),
  state      jsonb not null,
  version    bigint not null default 1,
  expires_at timestamptz not null
);
comment on table public.game_draw_games is 'État vivant d''une partie du jeu de dessin (image de référence comprise). Serveur seulement, durée de vie 4 h.';
create unique index game_draw_games_code_idx on public.game_draw_games (code);
create index game_draw_games_owner_idx on public.game_draw_games (owner_id);
create index game_draw_games_expires_idx on public.game_draw_games (expires_at);

create table public.game_draw_observations (
  id             uuid primary key default gen_random_uuid(),
  -- Identifiant de la partie : sans clé étrangère, l'observation survit à l'expiration de l'état vivant.
  game_ref       uuid not null,
  round_number   integer not null check (round_number between 1 and 8),
  participant_id uuid not null references public.participants (id) on delete cascade,
  recorded_by    uuid references public.profiles (id) on delete set null,
  kind           text not null check (kind in ('kpi', 'behavior')),
  role           text not null check (role in ('communicant', 'drawer')),
  -- Comportement relevé par l'animateur (kind = 'behavior') : code court, tonalité, note libre.
  behavior       text check (behavior is null or behavior ~ '^[a-z_]{2,40}$'),
  tone           text check (tone is null or tone in ('strength', 'watch')),
  note           text check (note is null or char_length(note) <= 1000),
  -- Indicateurs de la manche (kind = 'kpi') : voir src/lib/jeux/dessin/stats.ts.
  metrics        jsonb,
  image_ref      text check (image_ref is null or image_ref ~ '^[a-z0-9-]{2,60}$'),
  difficulty     text check (difficulty is null or difficulty in ('facile', 'moyen', 'difficile')),
  question_mode  text check (question_mode is null or question_mode in ('libre', 'communicant', 'oui_non')),
  created_at     timestamptz not null default now(),
  constraint game_draw_observations_shape check (
    (kind = 'kpi' and metrics is not null and behavior is null)
    or (kind = 'behavior' and behavior is not null and metrics is null)
  )
);
comment on table public.game_draw_observations is
  'Indicateurs et comportements relevés pendant le jeu de dessin. Aide à l''observation : aucun score, hors bilan/passeport/impact. Écrit par le serveur seulement ; jamais lisible par le participant ni l''organisme. Conservation 24 mois.';
-- Un seul jeu d'indicateurs par participant et par manche : enregistrer deux fois ne duplique rien.
create unique index game_draw_observations_kpi_once on public.game_draw_observations (game_ref, round_number, participant_id) where kind = 'kpi';
create index game_draw_observations_participant_idx on public.game_draw_observations (participant_id, created_at desc);
create index game_draw_observations_game_idx on public.game_draw_observations (game_ref, round_number);
create index game_draw_observations_recorded_by_idx on public.game_draw_observations (recorded_by);

alter table public.game_draw_games enable row level security;
alter table public.game_draw_games force row level security;
alter table public.game_draw_observations enable row level security;
alter table public.game_draw_observations force row level security;

-- L'état vivant n'a aucun droit côté client : seules les routes (clé de service) le lisent.
revoke all on public.game_draw_games from anon, authenticated;
grant all on public.game_draw_games to service_role;

create policy game_draw_observations_select on public.game_draw_observations for select to authenticated
  using (
    (select private.is_admin())
    or recorded_by = (select auth.uid())
    or (select private.trains_participant(participant_id))
  );

revoke all on public.game_draw_observations from anon, authenticated;
grant select on public.game_draw_observations to authenticated;
grant all on public.game_draw_observations to service_role;

-- Journal d'activité : identifiants et nombres seulement (jamais de note ni de pseudo).
create or replace function private.game_draw_games_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.audit('game_draw.created', 'game_draw', new.id::text, null, null, jsonb_build_object('owner_id', new.owner_id));
  return new;
end;
$$;
create trigger game_draw_games_audit after insert on public.game_draw_games
  for each row execute function private.game_draw_games_audit();

create or replace function private.game_draw_observations_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in select game_ref, kind, count(*) as n from new_rows group by game_ref, kind loop
    perform private.audit('game_draw_observations.recorded', 'game_draw', r.game_ref::text, null, null,
      jsonb_build_object('kind', r.kind, 'rows', r.n));
  end loop;
  return null;
end;
$$;
create trigger game_draw_observations_audit after insert on public.game_draw_observations
  referencing new table as new_rows
  for each statement execute function private.game_draw_observations_audit();

-- Purge des états expirés (appelée à la création d'une partie, comme purge_expired_games).
create or replace function public.purge_expired_draw_games()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if (select auth.role()) is distinct from 'service_role' and not private.is_admin() then
    raise exception 'Réservé au serveur.' using errcode = '42501';
  end if;
  with gone as (delete from public.game_draw_games where expires_at < now() returning id)
  select count(*) into v_count from gone;
  return v_count;
end;
$$;
revoke all on function public.purge_expired_draw_games() from public, anon, authenticated;
grant execute on function public.purge_expired_draw_games() to service_role;

-- Conservation : 24 mois (à valider), à planifier comme la purge des résultats de jeux.
create or replace function public.purge_old_game_draw_observations(p_retention interval default interval '24 months')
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
  with gone as (delete from public.game_draw_observations where created_at < now() - p_retention returning 1)
  select count(*) into v_count from gone;
  return v_count;
end;
$$;
revoke all on function public.purge_old_game_draw_observations(interval) from public, anon, authenticated;
grant execute on function public.purge_old_game_draw_observations(interval) to service_role;
