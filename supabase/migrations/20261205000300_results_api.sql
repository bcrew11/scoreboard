-- Transactional result API. Every write to results goes through these
-- functions, which enforce permissions, validate structure, attribute the
-- submission, keep a revision history and guarantee idempotency.
--
-- Full rule validation (score ranges, winner derivation, placements) runs in
-- the shared TypeScript domain layer on the server before calling these; the
-- checks here are the database's own guarantees and do not trust the caller.

create or replace function public.hit_rate_limit(p_bucket text, p_limit integer, p_window interval) returns void
language plpgsql security definer set search_path = public as $$
declare w timestamptz := date_bin(p_window, now(), timestamptz '2000-01-01'); n integer;
begin
  insert into public.rate_limits (user_id, bucket, window_start, hits) values (auth.uid(), p_bucket, w, 1)
  on conflict (user_id, bucket, window_start) do update set hits = rate_limits.hits + 1
  returning hits into n;
  if n > p_limit then raise exception 'Too many requests. Try again shortly.' using errcode = 'P0429'; end if;
  delete from public.rate_limits where window_start < now() - interval '1 day';
end $$;

create or replace function public.result_snapshot(p_result_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(r) || jsonb_build_object(
    'participants', coalesce((select jsonb_agg(to_jsonb(p) order by p.player_id) from public.result_participants p where p.result_id = r.id), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(to_jsonb(t) order by t.team_index) from public.result_teams t where t.result_id = r.id), '[]'::jsonb))
  from public.results r where r.id = p_result_id
$$;

-- Validates participants/teams against the rule version and writes them.
create or replace function public.write_result_rows(p_result_id uuid, p_rules jsonb, p_participants jsonb, p_teams jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  fmt text := p_rules ->> 'format';
  n integer := jsonb_array_length(p_participants);
  bad integer;
begin
  if jsonb_typeof(p_participants) <> 'array' then raise exception 'participants must be an array' using errcode = '22023'; end if;
  if n < (p_rules ->> 'minParticipants')::int or n > (p_rules ->> 'maxParticipants')::int then
    raise exception 'Expected between % and % participants', p_rules ->> 'minParticipants', p_rules ->> 'maxParticipants' using errcode = '22023';
  end if;
  select count(*) into bad from jsonb_array_elements(p_participants) e
    left join public.players pl on pl.id = (e ->> 'playerId')::uuid
   where pl.id is null or pl.archived_at is not null;
  if bad > 0 then raise exception 'Unknown or archived player' using errcode = '22023'; end if;

  insert into public.result_participants (result_id, player_id, team_index, placement, absolute_position, score, time_ms)
  select p_result_id, (e ->> 'playerId')::uuid, (e ->> 'teamIndex')::smallint, (e ->> 'placement')::smallint,
         (e ->> 'absolutePosition')::smallint, (e ->> 'score')::numeric, (e ->> 'timeMs')::bigint
    from jsonb_array_elements(p_participants) e;

  if fmt = 'fastest_time' and exists (select 1 from public.result_participants where result_id = p_result_id and time_ms is null) then
    raise exception 'A time is required' using errcode = '22023';
  end if;
  if fmt in ('highest_score', 'lowest_score') and exists (select 1 from public.result_participants where result_id = p_result_id and score is null) then
    raise exception 'A score is required' using errcode = '22023';
  end if;
  if fmt <> 'team' and exists (select 1 from public.result_participants where result_id = p_result_id and placement is null) then
    raise exception 'Every participant needs a resolved placement' using errcode = '22023';
  end if;
  if fmt in ('head_to_head', 'outcome_only') and coalesce((p_rules ->> 'allowDraws')::boolean, false) = false
     and (select count(distinct placement) from public.result_participants where result_id = p_result_id) < 2 then
    raise exception 'Draws are not permitted in this category' using errcode = '22023';
  end if;
  if fmt = 'team' then
    if p_teams is null or jsonb_typeof(p_teams) <> 'array' or jsonb_array_length(p_teams) < 2 then
      raise exception 'Team results need at least two teams' using errcode = '22023';
    end if;
    insert into public.result_teams (result_id, team_index, placement, score)
    select p_result_id, (t ->> 'teamIndex')::smallint, (t ->> 'placement')::smallint, (t ->> 'score')::numeric
      from jsonb_array_elements(p_teams) t;
    if exists (select 1 from public.result_participants p where p.result_id = p_result_id
                and not exists (select 1 from public.result_teams t where t.result_id = p_result_id and t.team_index = p.team_index)) then
      raise exception 'Every player must belong to a submitted team' using errcode = '22023';
    end if;
  end if;
end $$;

create or replace function public.submit_result(
  p_category_id uuid,
  p_played_at timestamptz,
  p_participants jsonb,
  p_teams jsonb default null,
  p_notes text default null,
  p_idempotency_key uuid default null,
  p_parent_result_id uuid default null,
  p_tournament_match_id uuid default null,
  p_child_result_ids uuid[] default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  existing public.results;
  cat record;
  rv public.category_rule_versions;
  mode text;
  st public.result_status := 'official';
  rid uuid;
  tm record;
begin
  if not public.is_member() then raise exception 'Not permitted' using errcode = '42501'; end if;
  if p_idempotency_key is null then raise exception 'idempotency key required' using errcode = '22023'; end if;

  -- Serialize concurrent submissions with the same key; a retry returns the original.
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select * into existing from public.results where idempotency_key = p_idempotency_key;
  if found then
    if existing.submitted_by is distinct from auth.uid() then raise exception 'Duplicate key' using errcode = '23505'; end if;
    return jsonb_build_object('id', existing.id, 'status', existing.status, 'duplicate', true);
  end if;

  perform public.hit_rate_limit('submit_result', 120, interval '10 minutes');

  select c.id, c.current_version, c.archived_at as c_arch, g.archived_at as g_arch into cat
    from public.categories c join public.games g on g.id = c.game_id where c.id = p_category_id;
  if not found then raise exception 'Unknown category' using errcode = '22023'; end if;
  if (cat.c_arch is not null or cat.g_arch is not null) and not public.is_admin() then
    raise exception 'This category is archived' using errcode = '22023';
  end if;
  select * into rv from public.category_rule_versions where category_id = p_category_id and version = cat.current_version;
  if p_played_at > now() + interval '1 day' then raise exception 'Played-at cannot be in the future' using errcode = '22023'; end if;

  if p_parent_result_id is not null and not exists (
      select 1 from public.results r join public.categories c on c.id = r.category_id
       where r.id = p_parent_result_id and c.game_id = (select game_id from public.categories where id = p_category_id)) then
    raise exception 'Parent result must belong to the same game' using errcode = '22023';
  end if;

  if p_tournament_match_id is not null then
    select t.status, t.category_id into tm from public.tournament_matches m join public.tournaments t on t.id = m.tournament_id
     where m.id = p_tournament_match_id;
    if not found or tm.status <> 'active' then raise exception 'Tournament is not active' using errcode = '22023'; end if;
    if tm.category_id <> p_category_id then raise exception 'Tournament match belongs to another category' using errcode = '22023'; end if;
  end if;

  select verification_mode into mode from public.app_settings;
  if not public.is_admin() and mode in ('opponent', 'admin') then st := 'pending'; end if;

  insert into public.results (category_id, rule_version_id, played_at, submitted_by, status, notes, idempotency_key, parent_result_id, tournament_match_id)
  values (p_category_id, rv.id, coalesce(p_played_at, now()), auth.uid(), st, nullif(trim(p_notes), ''), p_idempotency_key, p_parent_result_id, p_tournament_match_id)
  returning id into rid;

  perform public.write_result_rows(rid, rv.rules, p_participants, p_teams);

  -- Optionally link earlier results (e.g. the races of this Grand Prix) as children,
  -- so the same play is not rated twice.
  if p_child_result_ids is not null and cardinality(p_child_result_ids) > 0 then
    if exists (select 1 from public.results r join public.categories c on c.id = r.category_id
                where r.id = any(p_child_result_ids)
                  and (r.parent_result_id is not null or r.id = rid
                       or c.game_id <> (select game_id from public.categories where id = p_category_id)
                       or (r.submitted_by is distinct from auth.uid() and not public.is_admin()))) then
      raise exception 'Linked results must be your own unlinked results from the same game' using errcode = '22023';
    end if;
    update public.results set parent_result_id = rid where id = any(p_child_result_ids);
  end if;
  return jsonb_build_object('id', rid, 'status', st, 'duplicate', false);
end $$;

-- Administrator edit of any result. The previous state is preserved.
create or replace function public.admin_update_result(
  p_result_id uuid,
  p_played_at timestamptz,
  p_participants jsonb,
  p_teams jsonb default null,
  p_notes text default null,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare r public.results; rv public.category_rule_versions;
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  select * into r from public.results where id = p_result_id for update;
  if not found then raise exception 'Unknown result' using errcode = '22023'; end if;
  select * into rv from public.category_rule_versions where id = r.rule_version_id;
  insert into public.result_revisions (result_id, revision, action, snapshot, reason, changed_by)
  values (r.id, r.revision, 'edit', public.result_snapshot(r.id), p_reason, auth.uid());
  delete from public.result_participants where result_id = r.id;
  delete from public.result_teams where result_id = r.id;
  perform public.write_result_rows(r.id, rv.rules, p_participants, p_teams);
  update public.results set played_at = p_played_at, notes = nullif(trim(p_notes), ''), revision = revision + 1 where id = r.id;
  insert into public.activity_events (type, actor, result_id, payload) values ('correction', auth.uid(), r.id, jsonb_build_object('reason', p_reason));
end $$;

-- Void. Admins can void anything; a submitter can undo their own submission for 10 minutes.
create or replace function public.void_result(p_result_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.results;
begin
  select * into r from public.results where id = p_result_id for update;
  if not found then raise exception 'Unknown result' using errcode = '22023'; end if;
  if not (public.is_admin() or (public.is_member() and r.submitted_by = auth.uid() and r.submitted_at > now() - interval '10 minutes')) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if r.status = 'voided' then return; end if;
  insert into public.result_revisions (result_id, revision, action, snapshot, reason, changed_by)
  values (r.id, r.revision, 'void', public.result_snapshot(r.id), p_reason, auth.uid());
  update public.results set status = 'voided', voided_at = now(), voided_by = auth.uid(), void_reason = p_reason, revision = revision + 1 where id = r.id;
  insert into public.activity_events (type, actor, result_id, payload) values ('void', auth.uid(), r.id, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.restore_result(p_result_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.results;
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  select * into r from public.results where id = p_result_id for update;
  if r.status <> 'voided' then raise exception 'Only voided results can be restored' using errcode = '22023'; end if;
  insert into public.result_revisions (result_id, revision, action, snapshot, reason, changed_by)
  values (r.id, r.revision, 'restore', public.result_snapshot(r.id), p_reason, auth.uid());
  update public.results set status = 'official', voided_at = null, voided_by = null, void_reason = null, revision = revision + 1 where id = r.id;
  insert into public.activity_events (type, actor, result_id, payload) values ('restore', auth.uid(), r.id, '{}'::jsonb);
end $$;

-- Verification workflow. 'confirm' is available to an opposing participant
-- when opponent confirmation is enabled; the rest are administrator decisions.
create or replace function public.review_result(p_result_id uuid, p_action text, p_reason text default null) returns public.result_status
language plpgsql security definer set search_path = public as $$
declare r public.results; mode text; new_status public.result_status; me uuid := public.my_player_id();
begin
  select * into r from public.results where id = p_result_id for update;
  if not found then raise exception 'Unknown result' using errcode = '22023'; end if;
  select verification_mode into mode from public.app_settings;
  if p_action = 'confirm' then
    if r.status <> 'pending' or mode <> 'opponent' or r.submitted_by = auth.uid() or me is null
       or not exists (select 1 from public.result_participants where result_id = r.id and player_id = me) then
      raise exception 'Not permitted' using errcode = '42501';
    end if;
    new_status := 'official';
  elsif p_action = 'dispute' then
    if not (public.is_admin() or (me is not null and exists (select 1 from public.result_participants where result_id = r.id and player_id = me))) then
      raise exception 'Not permitted' using errcode = '42501';
    end if;
    if r.status not in ('pending', 'official') then raise exception 'Cannot dispute this result' using errcode = '22023'; end if;
    new_status := 'disputed';
  elsif p_action in ('approve', 'reject') then
    if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
    if r.status not in ('pending', 'disputed') then raise exception 'Result is not awaiting review' using errcode = '22023'; end if;
    new_status := case when p_action = 'approve' then 'official' else 'rejected' end::public.result_status;
  else
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  insert into public.result_revisions (result_id, revision, action, snapshot, reason, changed_by)
  values (r.id, r.revision, p_action, public.result_snapshot(r.id), p_reason, auth.uid());
  update public.results set status = new_status, revision = revision + 1 where id = r.id;
  return new_status;
end $$;

create or replace function public.request_correction(p_result_id uuid, p_reason text, p_proposed jsonb default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid;
begin
  if not public.is_member() then raise exception 'Not permitted' using errcode = '42501'; end if;
  perform public.hit_rate_limit('correction', 20, interval '1 hour');
  insert into public.correction_requests (result_id, requested_by, reason, proposed)
  values (p_result_id, auth.uid(), p_reason, p_proposed) returning correction_requests.id into id;
  return id;
end $$;

create or replace function public.review_correction(p_request_id uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  update public.correction_requests
     set status = case when p_accept then 'accepted' else 'rejected' end::public.request_status,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
   where id = p_request_id and status = 'open';
  if not found then raise exception 'Request is not open' using errcode = '22023'; end if;
end $$;

-- New rule version for a category (admin). Existing results keep their version.
create or replace function public.add_rule_version(p_category_id uuid, p_rules jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  select current_version + 1 into v from public.categories where id = p_category_id for update;
  if v is null then raise exception 'Unknown category' using errcode = '22023'; end if;
  insert into public.category_rule_versions (category_id, version, format, rules, created_by)
  values (p_category_id, v, (p_rules ->> 'format')::public.scoring_format, p_rules, auth.uid());
  update public.categories set current_version = v where id = p_category_id;
  return v;
end $$;

-- Create a category together with its first rule version (admin).
create or replace function public.create_category(p_game_id uuid, p_slug text, p_name text, p_rules jsonb, p_description text default null, p_display_order integer default 0)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  insert into public.categories (game_id, slug, name, description, display_order) values (p_game_id, p_slug, p_name, p_description, p_display_order)
  returning id into cid;
  insert into public.category_rule_versions (category_id, version, format, rules, created_by)
  values (cid, 1, (p_rules ->> 'format')::public.scoring_format, p_rules, auth.uid());
  return cid;
end $$;

-- Replace the derived caches in one transaction (admin "Recalculate statistics").
create or replace function public.replace_derived_caches(p_rating_events jsonb, p_snapshots jsonb, p_records jsonb, p_milestones jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  delete from public.rating_events where true;
  delete from public.rating_snapshots where true;
  delete from public.record_history where true;
  delete from public.milestones where true;
  insert into public.rating_events (result_id, pool, player_id, rating_before, rating_after, delta, provisional, played_at)
  select (e->>'resultId')::uuid, e->>'pool', (e->>'playerId')::uuid, (e->>'before')::numeric, (e->>'after')::numeric, (e->>'delta')::numeric, (e->>'provisional')::boolean, to_timestamp((e->>'playedAt')::double precision / 1000)
    from jsonb_array_elements(p_rating_events) e;
  insert into public.rating_snapshots (pool, player_id, rating, peak, contests, provisional)
  select e->>'pool', (e->>'playerId')::uuid, (e->>'rating')::numeric, (e->>'peak')::numeric, (e->>'contests')::int, (e->>'provisional')::boolean
    from jsonb_array_elements(p_snapshots) e;
  insert into public.record_history (record_key, entry_index, record_type, game_id, category_id, value, holders, established_at, broken_at, improvement)
  select e->>'key', (e->>'index')::int, e->>'type', nullif(e->>'gameId', '')::uuid, nullif(e->>'categoryId', '')::uuid, (e->>'value')::numeric, e->'holders',
         to_timestamp((e->>'establishedAt')::double precision / 1000), to_timestamp((e->>'brokenAt')::double precision / 1000), (e->>'improvement')::numeric
    from jsonb_array_elements(p_records) e;
  insert into public.milestones (key, player_id, kind, label, achieved_at, result_id)
  select e->>'key', (e->>'playerId')::uuid, e->>'kind', e->>'label', to_timestamp((e->>'at')::double precision / 1000), nullif(e->>'resultId', '')::uuid
    from jsonb_array_elements(p_milestones) e;
  insert into public.audit_log (actor, action, entity) values (auth.uid(), 'recalculate', 'derived_caches');
end $$;

-- Data integrity checks (admin).
create or replace function public.integrity_report() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  return jsonb_build_object(
    'resultsWithoutParticipants', (select count(*) from public.results r where not exists (select 1 from public.result_participants p where p.result_id = r.id)),
    'resultsWithStaleRuleVersion', (select count(*) from public.results r join public.category_rule_versions v on v.id = r.rule_version_id where v.category_id <> r.category_id),
    'participantsWithArchivedPlayers', (select count(*) from public.result_participants p join public.players pl on pl.id = p.player_id where pl.archived_at is not null),
    'teamResultsMissingTeams', (select count(*) from public.results r join public.category_rule_versions v on v.id = r.rule_version_id where v.format = 'team' and not exists (select 1 from public.result_teams t where t.result_id = r.id)),
    'pendingResults', (select count(*) from public.results where status in ('pending', 'disputed')),
    'openCorrectionRequests', (select count(*) from public.correction_requests where status = 'open'),
    'resultsOutsideAnySeason', (select count(*) from public.results r where not exists (select 1 from public.seasons s where r.played_at >= s.starts_at and r.played_at < s.ends_at)),
    'checkedAt', now()
  );
end $$;

-- Function privileges: authenticated callers only; each function checks roles itself.
revoke execute on function public.write_result_rows(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.hit_rate_limit(text, integer, interval) from public, anon, authenticated;
revoke execute on all functions in schema public from anon;

-- Realtime: broadcast committed result changes so open screens refresh.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.results, public.result_participants, public.tournaments, public.activity_events;
  end if;
end $$;
