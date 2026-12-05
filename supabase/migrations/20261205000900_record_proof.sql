-- Mario Kart VS (points-ranked multiplayer) needs no schema change: it is a
-- category rule (placementFrom = "score"). This migration adds record photos:
-- a solo result that sets or ties the house record in a category with
-- requireRecordProof must include a photo, stored in the private "proofs" bucket.

alter table public.results add column if not exists proof_path text check (char_length(proof_path) <= 300);

do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('proofs', 'proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;
  execute $p$create policy "members upload own proofs" on storage.objects for insert to authenticated
    with check (bucket_id = 'proofs' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute $p$create policy "viewers read proofs" on storage.objects for select to anon, authenticated
    using (bucket_id = 'proofs' and public.can_view())$p$;
  execute $p$create policy "admins manage proofs" on storage.objects for all to authenticated
    using (bucket_id = 'proofs' and public.is_admin()) with check (bucket_id = 'proofs' and public.is_admin())$p$;
end $$;

drop function if exists public.submit_result(uuid, timestamptz, jsonb, jsonb, text, uuid, uuid, uuid, uuid[]);

create or replace function public.submit_result(
  p_category_id uuid,
  p_played_at timestamptz,
  p_participants jsonb,
  p_teams jsonb default null,
  p_notes text default null,
  p_idempotency_key uuid default null,
  p_parent_result_id uuid default null,
  p_tournament_match_id uuid default null,
  p_child_result_ids uuid[] default null,
  p_proof_path text default null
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
  fmt text;
  val numeric;
  best numeric;
  has_proof boolean;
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

  -- Record photos: a solo result that sets or ties the house record must include one.
  fmt := rv.rules ->> 'format';
  if coalesce((rv.rules ->> 'requireRecordProof')::boolean, false) and fmt in ('fastest_time', 'highest_score', 'lowest_score') then
    val := case when fmt = 'fastest_time' then (p_participants -> 0 ->> 'timeMs')::numeric else (p_participants -> 0 ->> 'score')::numeric end;
    select case when fmt = 'highest_score' then max(case when fmt = 'fastest_time' then p.time_ms else p.score end)
                else min(case when fmt = 'fastest_time' then p.time_ms else p.score end) end
      into best
      from public.results r join public.result_participants p on p.result_id = r.id
     where r.category_id = p_category_id and r.status = 'official';
    if val is not null and (best is null or (fmt = 'highest_score' and val >= best) or (fmt <> 'highest_score' and val <= best)) then
      if p_proof_path is null or split_part(p_proof_path, '/', 1) <> auth.uid()::text then
        raise exception 'This is a new record. Attach a photo of it to submit.' using errcode = '22023';
      end if;
      if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
        execute 'select exists (select 1 from storage.objects where bucket_id = ''proofs'' and name = $1)' into has_proof using p_proof_path;
        if not has_proof then raise exception 'The record photo did not finish uploading. Try again.' using errcode = '22023'; end if;
      end if;
    end if;
  end if;

  select verification_mode into mode from public.app_settings;
  if not public.is_admin() and mode in ('opponent', 'admin') then st := 'pending'; end if;

  insert into public.results (category_id, rule_version_id, played_at, submitted_by, status, notes, idempotency_key, parent_result_id, tournament_match_id, proof_path)
  values (p_category_id, rv.id, coalesce(p_played_at, now()), auth.uid(), st, nullif(trim(p_notes), ''), p_idempotency_key, p_parent_result_id, p_tournament_match_id, p_proof_path)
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


revoke execute on function public.submit_result(uuid, timestamptz, jsonb, jsonb, text, uuid, uuid, uuid, uuid[], text) from public, anon;
grant execute on function public.submit_result(uuid, timestamptz, jsonb, jsonb, text, uuid, uuid, uuid, uuid[], text) to authenticated;
