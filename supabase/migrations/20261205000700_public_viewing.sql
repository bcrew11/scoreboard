-- Public read-only viewing: anyone with the link can see standings and
-- statistics; signing in is required only to make changes.
-- Controlled by app_settings.guest_access ("Anyone with the link can view"),
-- now on by default. Writes are unchanged: they still require a member.

alter table public.app_settings alter column guest_access set default true;
update public.app_settings set guest_access = true;

-- Visitors who are not signed in (anon) and signed-in non-members see the
-- house when public viewing is on.
create or replace function public.can_view() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member() or coalesce((select guest_access from public.app_settings), false)
$$;

grant execute on function public.is_admin(), public.is_member(), public.can_view(), public.my_player_id() to anon;

do $$
declare t text;
begin
  foreach t in array array['players','games','categories','category_rule_versions','seasons','tournaments',
    'tournament_participants','tournament_matches','rating_events','rating_snapshots','record_history','milestones',
    'results','result_participants','result_teams','activity_events','app_settings']
  loop
    execute format('grant select on public.%I to anon', t);
  end loop;
  foreach t in array array['players','games','categories','category_rule_versions','seasons','tournaments',
    'tournament_participants','tournament_matches','rating_events','rating_snapshots','record_history','milestones']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (public.can_view())', t || '_read', t);
  end loop;
end $$;

drop policy results_read on public.results;
create policy results_read on public.results for select to anon, authenticated
  using (public.is_member() or (public.can_view() and status = 'official'));
drop policy result_participants_read on public.result_participants;
create policy result_participants_read on public.result_participants for select to anon, authenticated
  using (exists (select 1 from public.results r where r.id = result_id));
drop policy result_teams_read on public.result_teams;
create policy result_teams_read on public.result_teams for select to anon, authenticated
  using (exists (select 1 from public.results r where r.id = result_id));
drop policy activity_events_read on public.activity_events;
create policy activity_events_read on public.activity_events for select to anon, authenticated using (public.can_view());
drop policy settings_read on public.app_settings;
create policy settings_read on public.app_settings for select to anon, authenticated using (true);

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute 'drop policy if exists "viewers read avatars" on storage.objects';
    execute $p$create policy "viewers read avatars" on storage.objects for select to anon, authenticated
      using (bucket_id in ('avatars', 'game-images') and public.can_view())$p$;
  end if;
end $$;
