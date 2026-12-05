-- Hot Seat (Trackmania) as sessions of races.
-- "Hot Seat" becomes a session ranked by race wins (the winner gets head-to-head
-- wins); each race is saved to "Hot Seat races", which has its own leaderboard
-- and player-vs-player records and is kept out of the general head-to-head.
-- Data-only and guarded: does nothing where there is no Trackmania Hot Seat category.
do $$
declare gid uuid; hs record; rid uuid;
begin
  select id into gid from public.games where slug = 'trackmania';
  if gid is null then return; end if;
  select id, current_version, slug into hs from public.categories where game_id = gid and name = 'Hot Seat';
  if hs.id is null then return; end if;

  if not exists (select 1 from public.categories where game_id = gid and slug = 'hot-seat-races') then
    insert into public.categories (game_id, slug, name, display_order) values (gid, 'hot-seat-races', 'Hot Seat races', 1) returning id into rid;
    insert into public.category_rule_versions (category_id, version, format, rules) values (rid, 1, 'multiplayer_placement',
      '{"format":"multiplayer_placement","minParticipants":2,"maxParticipants":8,"allowDraws":false,"pairwiseFromPlacements":true,
        "ratingScope":"category","kFactor":32,"provisionalContests":5,"minContestsForRanking":3,"countsInHeadToHead":false,"hideInEntry":true,
        "labels":{"placement":"Finish"}}');
  end if;

  if not exists (select 1 from public.category_rule_versions where category_id = hs.id and rules ->> 'sessionRacesCategory' = 'hot-seat-races') then
    insert into public.category_rule_versions (category_id, version, format, rules) values (hs.id, hs.current_version + 1, 'multiplayer_placement',
      '{"format":"multiplayer_placement","minParticipants":2,"maxParticipants":8,"placementFrom":"score","scoreRequired":true,"allowDraws":true,
        "scoreMin":0,"pairwiseFromPlacements":true,"ratingScope":"category","kFactor":32,"provisionalContests":5,"minContestsForRanking":3,
        "sessionRacesCategory":"hot-seat-races","labels":{"score":"Race wins"}}');
    update public.categories set current_version = hs.current_version + 1, display_order = 0 where id = hs.id;
  end if;
end $$;
