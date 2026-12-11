-- ════════════════════════════════════════════════════════════════════════════
-- Jeu « HAPPI Leadership » (jeu Unity installé sur un PC d'atelier) — lot 1 : appairage du poste et parties.
--
-- Le jeu ne parle jamais à la base : il appelle les routes /api/jeux/leadership/** avec un jeton d'appareil.
--
-- - game_leadership_devices : poste (PC) appairé par un animateur (formateur ou administrateur `games.manage`).
--   Appairage en deux temps : le jeu demande un code (code à afficher + secret d'appairage), l'animateur
--   approuve le code depuis son compte, le jeu échange son secret contre un jeton d'appareil (12 h, révocable).
--   Seules les EMPREINTES (SHA-256) du secret et du jeton sont conservées. Serveur seulement.
-- - game_leadership_games : partie créée par un poste appairé, au nom de l'animateur. Lisible par l'animateur
--   propriétaire et l'administrateur ; écrite par le serveur seulement.
--
-- Hors bilan, hors passeport, hors impact (comme les autres jeux). Joueurs, événements et résultats : lots suivants.
-- ════════════════════════════════════════════════════════════════════════════

create table public.game_leadership_devices (
  id                 uuid primary key default gen_random_uuid(),
  -- Code court affiché par le jeu et saisi (ou scanné) par l'animateur : 8 caractères sans ambiguïté.
  user_code          text not null check (user_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  device_code_hash   text not null check (device_code_hash ~ '^[0-9a-f]{64}$'),
  pairing_expires_at timestamptz not null,
  -- Animateur qui a approuvé le poste (nul tant que l'appairage n'est pas approuvé).
  owner_id           uuid references public.profiles (id) on delete cascade,
  approved_at        timestamptz,
  -- Jeton d'appareil : délivré une seule fois, après approbation.
  token_hash         text check (token_hash is null or token_hash ~ '^[0-9a-f]{64}$'),
  token_issued_at    timestamptz,
  expires_at         timestamptz,
  revoked_at         timestamptz,
  last_used_at       timestamptz,
  created_at         timestamptz not null default now(),
  constraint game_leadership_devices_approval check ((owner_id is null) = (approved_at is null)),
  constraint game_leadership_devices_token check (
    (token_hash is null and token_issued_at is null and expires_at is null)
    or (token_hash is not null and token_issued_at is not null and expires_at is not null and approved_at is not null)
  )
);
comment on table public.game_leadership_devices is
  'Postes appairés au jeu HAPPI Leadership (empreintes du secret d''appairage et du jeton seulement). Serveur seulement.';
create unique index game_leadership_devices_user_code_idx on public.game_leadership_devices (user_code);
create unique index game_leadership_devices_device_code_idx on public.game_leadership_devices (device_code_hash);
create unique index game_leadership_devices_token_idx on public.game_leadership_devices (token_hash) where token_hash is not null;
create index game_leadership_devices_owner_idx on public.game_leadership_devices (owner_id);

create table public.game_leadership_games (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.profiles (id) on delete cascade,
  device_id        uuid references public.game_leadership_devices (id) on delete set null,
  code             text not null check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  status           text not null default 'open' check (status in ('open', 'finished', 'cancelled')),
  scenario_id      text not null check (scenario_id ~ '^[a-z0-9_-]{2,60}$'),
  scenario_version text not null check (scenario_version ~ '^[A-Za-z0-9._-]{1,40}$'),
  game_version     text not null check (game_version ~ '^[A-Za-z0-9._-]{1,40}$'),
  created_at       timestamptz not null default now(),
  finished_at      timestamptz,
  constraint game_leadership_games_finished check ((status = 'open') = (finished_at is null))
);
comment on table public.game_leadership_games is
  'Parties du jeu HAPPI Leadership. Lisibles par l''animateur propriétaire et l''administrateur ; écrites par le serveur seulement. Hors bilan.';
create unique index game_leadership_games_code_idx on public.game_leadership_games (code);
create index game_leadership_games_owner_idx on public.game_leadership_games (owner_id, created_at desc);
create index game_leadership_games_device_idx on public.game_leadership_games (device_id);

alter table public.game_leadership_devices enable row level security;
alter table public.game_leadership_devices force row level security;
alter table public.game_leadership_games enable row level security;
alter table public.game_leadership_games force row level security;

-- Postes : aucun droit côté client, seules les routes (clé de service) les lisent.
revoke all on public.game_leadership_devices from anon, authenticated;
grant all on public.game_leadership_devices to service_role;

create policy game_leadership_games_select on public.game_leadership_games for select to authenticated
  using ((select private.is_admin()) or owner_id = (select auth.uid()));

revoke all on public.game_leadership_games from anon, authenticated;
grant select on public.game_leadership_games to authenticated;
grant all on public.game_leadership_games to service_role;

-- Journal d'activité : identifiants seulement (jamais d'empreinte ni de code).
create or replace function private.game_leadership_devices_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.approved_at is null and new.approved_at is not null then
    perform private.audit('game_leadership.device_approved', 'game_leadership_device', new.id::text, null, null,
      jsonb_build_object('owner_id', new.owner_id));
  end if;
  if old.revoked_at is null and new.revoked_at is not null then
    perform private.audit('game_leadership.device_revoked', 'game_leadership_device', new.id::text, null, null,
      jsonb_build_object('owner_id', new.owner_id));
  end if;
  return new;
end;
$$;
create trigger game_leadership_devices_audit after update on public.game_leadership_devices
  for each row execute function private.game_leadership_devices_audit();

create or replace function private.game_leadership_games_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.audit('game_leadership.created', 'game_leadership', new.id::text, null, null,
    jsonb_build_object('owner_id', new.owner_id, 'device_id', new.device_id, 'scenario_id', new.scenario_id));
  return new;
end;
$$;
create trigger game_leadership_games_audit after insert on public.game_leadership_games
  for each row execute function private.game_leadership_games_audit();

-- Purge des postes inutiles : appairage jamais approuvé (expiré), jeton expiré ou révoqué depuis plus de 7 jours.
-- Appelée à chaque demande d'appairage, comme les autres purges de jeux.
create or replace function public.purge_expired_leadership_devices()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if (select auth.role()) is distinct from 'service_role' and not private.is_admin() then
    raise exception 'Réservé au serveur.' using errcode = '42501';
  end if;
  with gone as (
    delete from public.game_leadership_devices
    where (token_hash is null and pairing_expires_at < now() - interval '1 day')
       or (expires_at is not null and expires_at < now() - interval '7 days')
       or (revoked_at is not null and revoked_at < now() - interval '7 days')
    returning id
  )
  select count(*) into v_count from gone;
  return v_count;
end;
$$;
revoke all on function public.purge_expired_leadership_devices() from public, anon, authenticated;
grant execute on function public.purge_expired_leadership_devices() to service_role;
