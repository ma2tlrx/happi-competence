-- ════════════════════════════════════════════════════════════════════════════
-- Contexte de session en UNE requête.
--
-- À chaque page et à chaque appel d'API, l'application relisait le compte connecté en quatre requêtes
-- (profil et droits, fiche participant, rattachement à un organisme, état de la double authentification).
-- Quand plusieurs personnes utilisent le site en même temps, ces allers-retours s'additionnent : cette
-- fonction renvoie tout d'un coup. Elle ne lit QUE le compte de l'appelant (auth.uid()) et rien d'autre.
-- L'application garde l'ancienne lecture en secours tant que cette migration n'est pas appliquée.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.my_session_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when p.id is null then null else jsonb_build_object(
    'profile', jsonb_build_object(
      'email', p.email, 'role', p.role, 'first_name', p.first_name, 'last_name', p.last_name,
      'phone', p.phone, 'status', p.status, 'is_demo', p.is_demo
    ),
    'permissions', coalesce((select jsonb_agg(rp.permission_code order by rp.permission_code) from public.role_permissions rp where rp.role_code = p.role), '[]'::jsonb),
    'participant_id', (select pa.id from public.participants pa where pa.user_id = p.id limit 1),
    'membership', (
      select jsonb_build_object('member_role', m.member_role, 'id', o.id, 'name', o.name, 'status', o.status)
      from public.organization_members m join public.organizations o on o.id = m.organization_id
      where m.user_id = p.id limit 1
    ),
    'mfa', public.my_mfa_status()
  ) end
  from (select (select auth.uid()) as uid) u
  left join public.profiles p on p.id = u.uid;
$$;

comment on function public.my_session_context() is
  'Compte connecté en une requête : profil, droits du rôle, fiche participant, organisme, double authentification. Ne lit que le compte de l''appelant.';

revoke all on function public.my_session_context() from public, anon;
grant execute on function public.my_session_context() to authenticated;
