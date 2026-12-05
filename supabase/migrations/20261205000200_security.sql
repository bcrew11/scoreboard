-- Roles, row-level security and audit logging.

-- ---------------------------------------------------------------- role helpers
-- SECURITY DEFINER so policies can consult profiles without recursive RLS.

create or replace function public.current_role_name() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where user_id = auth.uid() and is_active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where user_id = auth.uid() and is_active), false)
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('player', 'admin') from public.profiles where user_id = auth.uid() and is_active), false)
$$;

-- Members always; guests only while the administrator has enabled guest access.
create or replace function public.can_view() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member() or coalesce((
    select p.role = 'guest' and s.guest_access
    from public.profiles p cross join public.app_settings s
    where p.user_id = auth.uid() and p.is_active
  ), false)
$$;

create or replace function public.my_player_id() returns uuid
language sql stable security definer set search_path = public as $$
  select player_id from public.profiles where user_id = auth.uid() and is_active
$$;

-- ---------------------------------------------------------------- new users

-- Public sign-up is disabled in Supabase settings. As a second line of defence,
-- a new auth user gets an inactive guest profile unless an administrator
-- invited that email address.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invitations;
begin
  select * into inv from public.invitations
   where email = lower(new.email) and accepted_at is null and expires_at > now()
   order by created_at desc limit 1;
  if found then
    insert into public.profiles (user_id, role, player_id, email, is_active)
    values (new.id, inv.role, inv.player_id, lower(new.email), true);
    update public.invitations set accepted_at = now() where id = inv.id;
  else
    insert into public.profiles (user_id, role, email, is_active) values (new.id, 'guest', lower(new.email), false);
  end if;
  insert into public.appearance_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Nobody can change their own role or activation, and only admins can change anyone's.
-- Direct SQL by the database owner (auth.uid() is null) is allowed for setup.
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.role is distinct from old.role or new.is_active is distinct from old.is_active or new.player_id is distinct from old.player_id then
    if not public.is_admin() then raise exception 'Only administrators can change roles' using errcode = '42501'; end if;
    if new.user_id = auth.uid() and (new.role is distinct from old.role or new.is_active is distinct from old.is_active) then
      raise exception 'You cannot change your own permission level' using errcode = '42501';
    end if;
  end if;
  if new.user_id is distinct from old.user_id then raise exception 'user_id is immutable' using errcode = '42501'; end if;
  return new;
end $$;

create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile();

-- Initial administrator. Run once from the Supabase SQL editor (see README).
-- Not executable by browser clients.
create or replace function public.bootstrap_admin(p_email text, p_display_name text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid; pid uuid; base text;
begin
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then raise exception 'No auth user with email %. Create the user in Supabase Auth first.', p_email; end if;
  if p_display_name is not null then
    base := trim(both '-' from regexp_replace(lower(p_display_name), '[^a-z0-9]+', '-', 'g'));
    insert into public.players (display_name, slug) values (p_display_name, coalesce(nullif(base, ''), 'admin'))
    returning id into pid;
  end if;
  insert into public.profiles (user_id, role, is_active, email, player_id)
  values (uid, 'admin', true, lower(p_email), pid)
  on conflict (user_id) do update set role = 'admin', is_active = true, player_id = coalesce(excluded.player_id, profiles.player_id);
  insert into public.appearance_preferences (user_id) values (uid) on conflict do nothing;
  insert into public.audit_log (actor, action, entity, entity_id, after) values (null, 'bootstrap_admin', 'profiles', uid::text, jsonb_build_object('email', lower(p_email)));
  return uid;
end $$;
revoke all on function public.bootstrap_admin(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- audit

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (actor, action, entity, entity_id, before, after)
  values (
    auth.uid(), lower(tg_op), tg_table_name,
    coalesce(case when tg_op = 'DELETE' then null else to_jsonb(new) ->> coalesce(tg_argv[0], 'id') end, to_jsonb(old) ->> coalesce(tg_argv[0], 'id')),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

create trigger audit_players after insert or update or delete on public.players for each row execute function public.audit_row();
create trigger audit_profiles after insert or update or delete on public.profiles for each row execute function public.audit_row('user_id');
create trigger audit_games after insert or update or delete on public.games for each row execute function public.audit_row();
create trigger audit_categories after insert or update or delete on public.categories for each row execute function public.audit_row();
create trigger audit_rule_versions after insert or update or delete on public.category_rule_versions for each row execute function public.audit_row();
create trigger audit_seasons after insert or update or delete on public.seasons for each row execute function public.audit_row();
create trigger audit_tournaments after insert or update or delete on public.tournaments for each row execute function public.audit_row();
create trigger audit_settings after update on public.app_settings for each row execute function public.audit_row();
create trigger audit_invitations after insert or update or delete on public.invitations for each row execute function public.audit_row();
create trigger audit_results after insert or update on public.results for each row execute function public.audit_row();

-- History is never silently destroyed: results cannot be deleted by anyone
-- through the API. Use void_result instead.
create or replace function public.forbid_delete() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then raise exception 'Results cannot be deleted; void them instead' using errcode = '42501'; end if;
  return old;
end $$;
create trigger results_no_delete before delete on public.results for each row execute function public.forbid_delete();

-- ---------------------------------------------------------------- row-level security

alter table public.players enable row level security;
alter table public.profiles enable row level security;
alter table public.appearance_preferences enable row level security;
alter table public.invitations enable row level security;
alter table public.games enable row level security;
alter table public.categories enable row level security;
alter table public.category_rule_versions enable row level security;
alter table public.seasons enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_participants enable row level security;
alter table public.tournament_matches enable row level security;
alter table public.results enable row level security;
alter table public.result_teams enable row level security;
alter table public.result_participants enable row level security;
alter table public.result_revisions enable row level security;
alter table public.correction_requests enable row level security;
alter table public.app_settings enable row level security;
alter table public.audit_log enable row level security;
alter table public.activity_events enable row level security;
alter table public.rate_limits enable row level security;
alter table public.rating_events enable row level security;
alter table public.rating_snapshots enable row level security;
alter table public.record_history enable row level security;
alter table public.milestones enable row level security;

-- Competitive data: readable by members (and guests when enabled); written by admins.
do $$
declare t text;
begin
  foreach t in array array['players','games','categories','category_rule_versions','seasons','tournaments',
    'tournament_participants','tournament_matches','rating_events','rating_snapshots','record_history','milestones']
  loop
    execute format('create policy %I on public.%I for select to authenticated using (public.can_view())', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin', t);
  end loop;
end $$;

-- Results: readable by viewers; written only through SECURITY DEFINER functions.
-- Guests never see pending, disputed or rejected results.
create policy results_read on public.results for select to authenticated
  using (public.is_member() or (public.can_view() and status = 'official'));
create policy result_participants_read on public.result_participants for select to authenticated
  using (exists (select 1 from public.results r where r.id = result_id));
create policy result_teams_read on public.result_teams for select to authenticated
  using (exists (select 1 from public.results r where r.id = result_id));
create policy result_revisions_read on public.result_revisions for select to authenticated using (public.is_member());
create policy activity_events_read on public.activity_events for select to authenticated using (public.can_view());

create policy profiles_read_own on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy appearance_own on public.appearance_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy invitations_admin on public.invitations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy corrections_read on public.correction_requests for select to authenticated
  using (requested_by = auth.uid() or public.is_admin());

create policy settings_read on public.app_settings for select to authenticated using (true);
create policy settings_admin on public.app_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy audit_admin_read on public.audit_log for select to authenticated using (public.is_admin());
-- rate_limits: no policies; only SECURITY DEFINER functions touch it.

-- Anonymous visitors get nothing.
revoke all on all tables in schema public from anon;
