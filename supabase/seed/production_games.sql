-- Production game definitions. Contains no players and no results.
-- Safe to run more than once: existing games and categories are left alone.

create or replace function pg_temp.add_game(p_slug text, p_name text, p_order int, p_description text default null)
returns uuid language plpgsql as $$
declare gid uuid;
begin
  insert into public.games (slug, name, display_order, description) values (p_slug, p_name, p_order, p_description)
  on conflict (slug) do nothing;
  select id into gid from public.games where slug = p_slug;
  return gid;
end $$;

create or replace function pg_temp.add_category(p_game uuid, p_slug text, p_name text, p_order int, p_rules jsonb)
returns void language plpgsql as $$
declare cid uuid;
begin
  if exists (select 1 from public.categories where game_id = p_game and slug = p_slug) then return; end if;
  insert into public.categories (game_id, slug, name, display_order) values (p_game, p_slug, p_name, p_order) returning id into cid;
  insert into public.category_rule_versions (category_id, version, format, rules)
  values (cid, 1, (p_rules ->> 'format')::public.scoring_format, p_rules);
end $$;

do $$
declare g uuid;
  race jsonb := '{"format":"multiplayer_placement","minParticipants":2,"maxParticipants":12,"allowDraws":false,
    "trackAbsolutePosition":true,"pairwiseFromPlacements":true,"ratingScope":"game","kFactor":32,"provisionalContests":5,
    "minContestsForRanking":3,"labels":{"placement":"Finish"}}';
  gp jsonb := '{"format":"multiplayer_placement","minParticipants":2,"maxParticipants":12,"allowDraws":false,
    "trackAbsolutePosition":true,"pairwiseFromPlacements":true,"ratingScope":"game","kFactor":32,"provisionalContests":5,
    "minContestsForRanking":3,"scoreMin":0,"scoreMax":60,"unit":"pts","labels":{"score":"GP points","placement":"Final position"}}';
  vs jsonb := '{"format":"multiplayer_placement","minParticipants":2,"maxParticipants":12,"placementFrom":"score","scoreRequired":true,
    "allowDraws":true,"scoreMin":0,"unit":"pts","pairwiseFromPlacements":true,"ratingScope":"game","kFactor":32,"provisionalContests":5,
    "minContestsForRanking":3,"labels":{"score":"Total points"}}';
begin
  g := pg_temp.add_game('mario-kart-8-deluxe', 'Mario Kart 8 Deluxe', 10);
  perform pg_temp.add_category(g, 'race', 'Individual Race', 1, race);
  perform pg_temp.add_category(g, 'grand-prix', 'Grand Prix', 2, gp);
  perform pg_temp.add_category(g, 'vs', 'VS', 3, vs);

  g := pg_temp.add_game('mario-kart-wii', 'Mario Kart Wii', 20);
  perform pg_temp.add_category(g, 'race', 'Individual Race', 1, race);
  perform pg_temp.add_category(g, 'grand-prix', 'Grand Prix', 2, gp);
  perform pg_temp.add_category(g, 'vs', 'VS', 3, vs);

  -- Tracks are added by an administrator (Administration → Games → Trackmania → Add category).
  g := pg_temp.add_game('trackmania', 'Trackmania', 30, 'One category per track. Fastest time, millisecond precision.');

  g := pg_temp.add_game('sack-the-boot', 'Sack the Boot', 40);
  perform pg_temp.add_category(g, 'match', 'Match', 1,
    '{"format":"head_to_head","minParticipants":2,"maxParticipants":2,"scoreRequired":true,"allowDraws":false,"scoreMin":0,
      "ratingScope":"game","kFactor":32,"provisionalContests":5,"minContestsForRanking":3,"unit":"pts"}');

  g := pg_temp.add_game('wii-sports', 'Wii Sports', 50);
  perform pg_temp.add_category(g, 'bowling', 'Bowling', 1,
    '{"format":"highest_score","minParticipants":1,"maxParticipants":1,"scoreRequired":true,"scoreMin":0,"scoreMax":300,
      "contributesToRatings":false,"minContestsForRanking":1,"labels":{"score":"Score"}}');
  perform pg_temp.add_category(g, 'bowling-match', 'Bowling match', 2,
    '{"format":"multiplayer_placement","minParticipants":2,"maxParticipants":4,"scoreRequired":true,"scoreMin":0,"scoreMax":300,
      "allowDraws":true,"ratingScope":"category","kFactor":32,"provisionalContests":5,"minContestsForRanking":3,"labels":{"score":"Score"}}');
  perform pg_temp.add_category(g, 'tennis-singles', 'Tennis singles', 3,
    '{"format":"head_to_head","minParticipants":2,"maxParticipants":2,"scoreRequired":false,"scoreMin":0,"scoreMax":3,
      "allowDraws":false,"ratingScope":"category","kFactor":32,"provisionalContests":5,"minContestsForRanking":3,"labels":{"score":"Games"}}');
  perform pg_temp.add_category(g, 'tennis-doubles', 'Tennis doubles', 4,
    '{"format":"team","minParticipants":2,"maxParticipants":4,"minTeams":2,"maxTeams":2,"minTeamSize":1,"maxTeamSize":2,
      "scoreRequired":false,"scoreMin":0,"scoreMax":3,"allowDraws":false,"ratingScope":"category","kFactor":32,
      "provisionalContests":5,"minContestsForRanking":3,"labels":{"score":"Games"}}');
  perform pg_temp.add_category(g, 'baseball', 'Baseball', 5,
    '{"format":"head_to_head","minParticipants":2,"maxParticipants":2,"scoreRequired":true,"scoreMin":0,"allowDraws":false,
      "ratingScope":"category","kFactor":32,"provisionalContests":5,"minContestsForRanking":3,"unit":"runs","labels":{"score":"Runs"}}');
  perform pg_temp.add_category(g, 'golf-9-holes', 'Golf · 9 holes', 6,
    '{"format":"lowest_score","minParticipants":1,"maxParticipants":1,"scoreRequired":true,"scoreMin":1,"scoreMax":200,
      "contributesToRatings":false,"minContestsForRanking":1,"unit":"strokes","labels":{"score":"Strokes"}}');
  perform pg_temp.add_category(g, 'golf-3-beginner', 'Golf · 3 holes, Beginner', 7,
    '{"format":"lowest_score","minParticipants":1,"maxParticipants":1,"scoreRequired":true,"scoreMin":1,"scoreMax":100,
      "contributesToRatings":false,"minContestsForRanking":1,"unit":"strokes","labels":{"score":"Strokes"}}');
  perform pg_temp.add_category(g, 'golf-3-intermediate', 'Golf · 3 holes, Intermediate', 8,
    '{"format":"lowest_score","minParticipants":1,"maxParticipants":1,"scoreRequired":true,"scoreMin":1,"scoreMax":100,
      "contributesToRatings":false,"minContestsForRanking":1,"unit":"strokes","labels":{"score":"Strokes"}}');
  perform pg_temp.add_category(g, 'golf-3-expert', 'Golf · 3 holes, Expert', 9,
    '{"format":"lowest_score","minParticipants":1,"maxParticipants":1,"scoreRequired":true,"scoreMin":1,"scoreMax":100,
      "contributesToRatings":false,"minContestsForRanking":1,"unit":"strokes","labels":{"score":"Strokes"}}');
  perform pg_temp.add_category(g, 'boxing', 'Boxing', 10,
    '{"format":"outcome_only","minParticipants":2,"maxParticipants":2,"allowDraws":true,"ratingScope":"category",
      "kFactor":32,"provisionalContests":5,"minContestsForRanking":3}');
end $$;

-- Trackmania official campaign tracks (Winter 2026 onward, up to the current campaign). No results.
select public.ensure_trackmania_campaigns();
