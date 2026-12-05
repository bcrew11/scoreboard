-- DEVELOPMENT DATA ONLY. Fictional players and generated results for visual
-- and functional testing. Never run this against the production project.
-- It refuses to run unless you opt in for the session:
--   set scoreboard.allow_dev_seed = 'on';  \i supabase/seed/dev_seed.sql
\set ON_ERROR_STOP on

do $$
begin
  if coalesce(current_setting('scoreboard.allow_dev_seed', true), '') <> 'on' then
    raise exception 'Refusing to load development data. Run: set scoreboard.allow_dev_seed = ''on'';';
  end if;
end $$;

select setseed(0.42);

insert into public.players (display_name, slug, joined_at) values
  ('Dev Avery', 'dev-avery', '2026-08-20'), ('Dev Blair', 'dev-blair', '2026-08-20'), ('Dev Cruz', 'dev-cruz', '2026-08-20'),
  ('Dev Drew', 'dev-drew', '2026-08-20'), ('Dev Ellis', 'dev-ellis', '2026-08-20')
on conflict (slug) do nothing;

insert into public.seasons (name, starts_at, ends_at)
select 'Dev Fall 2026', '2026-08-15T05:00:00Z', '2026-12-20T06:00:00Z'
where not exists (select 1 from public.seasons where tstzrange(starts_at, ends_at) && tstzrange('2026-08-15T05:00:00Z', '2026-12-20T06:00:00Z'));

-- A Trackmania track for development.
do $$
declare g uuid := (select id from public.games where slug = 'trackmania');
begin
  if not exists (select 1 from public.categories where game_id = g and slug = 'dev-track-a') then
    insert into public.categories (game_id, slug, name) values (g, 'dev-track-a', 'Dev Track A');
    insert into public.category_rule_versions (category_id, version, format, rules)
    select id, 1, 'fastest_time', '{"format":"fastest_time","minParticipants":1,"maxParticipants":1,"decimals":3,"contributesToRatings":false,"minContestsForRanking":1}'
      from public.categories where game_id = g and slug = 'dev-track-a';
  end if;
end $$;

create or replace function pg_temp.dev_result(p_game text, p_cat text, p_at timestamptz, p_rows jsonb) returns uuid
language plpgsql as $$
declare cid uuid; rv uuid; rid uuid;
begin
  select c.id, v.id into cid, rv from public.categories c join public.games g on g.id = c.game_id
    join public.category_rule_versions v on v.category_id = c.id and v.version = c.current_version
   where g.slug = p_game and c.slug = p_cat;
  insert into public.results (category_id, rule_version_id, played_at, submitted_at, idempotency_key, notes)
  values (cid, rv, p_at, p_at, gen_random_uuid(), 'dev seed') returning id into rid;
  insert into public.result_participants (result_id, player_id, placement, absolute_position, score, time_ms)
  select rid, (select id from public.players where slug = r ->> 'p'), (r ->> 'place')::int, (r ->> 'abs')::int, (r ->> 'score')::numeric, (r ->> 'ms')::bigint
    from jsonb_array_elements(p_rows) r;
  return rid;
end $$;

do $$
declare
  players text[] := array['dev-avery', 'dev-blair', 'dev-cruz', 'dev-drew', 'dev-ellis'];
  strength numeric[] := array[1.25, 1.1, 1.0, 0.9, 0.8];
  i int; d timestamptz; a int; b int; sa int; sb int; order_ text[]; n int; rows jsonb; k int;
begin
  for i in 1..90 loop
    d := timestamptz '2026-08-22T01:00:00Z' + (i * interval '23 hours');
    -- Sack the Boot
    a := 1 + floor(random() * 5)::int; b := 1 + ((a + floor(random() * 4)::int) % 5);
    sa := floor(random() * 10 * strength[a])::int; sb := floor(random() * 10 * strength[b])::int;
    if sa = sb then sa := sa + 1; end if;
    perform pg_temp.dev_result('sack-the-boot', 'match', d, jsonb_build_array(
      jsonb_build_object('p', players[a], 'score', sa, 'place', case when sa > sb then 1 else 2 end),
      jsonb_build_object('p', players[b], 'score', sb, 'place', case when sb > sa then 1 else 2 end)));
    -- Mario Kart 8 race with 3–5 house players
    n := 3 + floor(random() * 3)::int;
    select array_agg(p order by random() / s) into order_ from (select unnest(players) p, unnest(strength) s order by random() limit n) x;
    rows := '[]'::jsonb;
    for k in 1..n loop
      rows := rows || jsonb_build_array(jsonb_build_object('p', order_[k], 'place', k, 'abs', k * 2));
    end loop;
    perform pg_temp.dev_result('mario-kart-8-deluxe', 'race', d + interval '1 hour', rows);
    -- Trackmania attempt
    a := 1 + floor(random() * 5)::int;
    perform pg_temp.dev_result('trackmania', 'dev-track-a', d + interval '2 hours',
      jsonb_build_array(jsonb_build_object('p', players[a], 'place', 1, 'ms', (52000 - strength[a] * 4000 + random() * 3000)::int)));
    -- Wii bowling
    if i % 3 = 0 then
      a := 1 + floor(random() * 5)::int;
      perform pg_temp.dev_result('wii-sports', 'bowling', d + interval '3 hours',
        jsonb_build_array(jsonb_build_object('p', players[a], 'place', 1, 'score', least(300, (120 + random() * 110 * strength[a])::int))));
    end if;
  end loop;
end $$;
