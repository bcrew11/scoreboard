-- Dumps the dataset in the same shape the app loads it, for tests/sql/engine_e2e.ts.
select json_build_object(
  'players', (select coalesce(json_agg(p), '[]') from players p),
  'games', (select coalesce(json_agg(g), '[]') from games g),
  'categories', (select coalesce(json_agg(c), '[]') from categories c),
  'versions', (select coalesce(json_agg(json_build_object('id', v.id, 'category_id', v.category_id, 'version', v.version, 'rules', v.rules, 'effective_from', v.effective_from)), '[]') from category_rule_versions v),
  'seasons', (select coalesce(json_agg(s), '[]') from seasons s),
  'results', (select coalesce(json_agg(r order by r.played_at, r.id), '[]') from (
    select r.*, (select coalesce(json_agg(p), '[]') from result_participants p where p.result_id = r.id) as result_participants,
                (select coalesce(json_agg(t), '[]') from result_teams t where t.result_id = r.id) as result_teams
    from results r) r)
);
