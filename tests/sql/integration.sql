-- SQL integration tests: authentication roles, RLS, transactional submission,
-- idempotency, corrections and administrative actions.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create or replace function pg_temp.act_as(p_email text) returns void language plpgsql security definer as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce((select id::text from auth.users where email = p_email), ''), false);
end $$;
create or replace function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not ilike '%' || p_like || '%' then raise exception 'Expected error like "%", got "%" for: %', p_like, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'Expected an error like "%" but statement succeeded: %', p_like, p_sql;
end $$;
create or replace function pg_temp.check(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_msg; end if; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------------------------------------------------------------- setup (database owner)
insert into auth.users (email) values ('admin@house.test');
select public.bootstrap_admin('admin@house.test', 'Morgan');
select pg_temp.check((select role = 'admin' from profiles p join auth.users u on u.id = p.user_id where u.email = 'admin@house.test'), 'bootstrap admin');

set role authenticated;
select pg_temp.act_as('admin@house.test');
insert into players (display_name, slug) values ('Alex', 'alex'), ('Blake', 'blake'), ('Casey', 'casey');
insert into invitations (email, role, player_id) select 'alex@house.test', 'player', id from players where slug = 'alex';
insert into invitations (email, role, player_id) select 'blake@house.test', 'player', id from players where slug = 'blake';
reset role;
insert into auth.users (email) values ('alex@house.test'), ('blake@house.test'), ('stranger@house.test');

select pg_temp.check((select role = 'player' and is_active from profiles p join auth.users u on u.id = p.user_id where u.email = 'alex@house.test'), 'invited user becomes player');
select pg_temp.check((select role = 'guest' and not is_active from profiles p join auth.users u on u.id = p.user_id where u.email = 'stranger@house.test'), 'uninvited user is an inactive guest');
select pg_temp.check((select accepted_at is not null from invitations where email = 'alex@house.test'), 'invitation consumed');

-- ---------------------------------------------------------------- permissions
set role anon;
select pg_temp.check((select count(*) = 5 from public.games), 'visitors can view games (public viewing)');
select pg_temp.expect_error('select count(*) from public.profiles', 'permission denied');
select pg_temp.expect_error('select count(*) from public.audit_log', 'permission denied');
select pg_temp.expect_error($$insert into public.games (slug, name) values ('x', 'X')$$, 'permission denied');
reset role;

set role authenticated;
select pg_temp.act_as('stranger@house.test');
select pg_temp.check((select count(*) = 5 from games), 'signed-in non-member can view when public viewing is on');
select pg_temp.expect_error($$select public.submit_result((select id from categories limit 1), now(), '[]', null, null, gen_random_uuid())$$, 'Not permitted');

select pg_temp.act_as('alex@house.test');
select pg_temp.check((select count(*) = 5 from games), 'player reads games');
select pg_temp.expect_error($$insert into games (slug, name) values ('x', 'X')$$, 'row-level security');
update profiles set role = 'admin' where user_id = auth.uid();
select pg_temp.check((select role = 'player' from profiles where user_id = auth.uid()), 'player cannot raise own role');
select pg_temp.check((select count(*) = 0 from audit_log), 'player cannot read audit log');
select pg_temp.expect_error($$select public.add_rule_version((select id from categories limit 1), '{"format":"head_to_head"}')$$, 'Not permitted');
select pg_temp.expect_error($$select public.bootstrap_admin('alex@house.test')$$, 'permission denied');

-- ---------------------------------------------------------------- submission, idempotency, transactions
create temp table ids (name text primary key, id uuid) on commit preserve rows;
grant all on ids to authenticated;
insert into ids values ('stb', (select c.id from categories c join games g on g.id = c.game_id where g.slug = 'sack-the-boot'));
insert into ids values ('alex', (select id from players where slug = 'alex')), ('blake', (select id from players where slug = 'blake')), ('casey', (select id from players where slug = 'casey'));
insert into ids values ('key1', gen_random_uuid());

select public.submit_result((select id from ids where name = 'stb'), now() - interval '1 hour',
  jsonb_build_array(
    jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'score', 7, 'placement', 1),
    jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'score', 3, 'placement', 2)),
  null, 'first match', (select id from ids where name = 'key1')) as r1 \gset
select pg_temp.check((:'r1'::jsonb ->> 'duplicate')::boolean = false, 'first submission created');
-- Retry with the same key (double tap / network retry) returns the same result.
select public.submit_result((select id from ids where name = 'stb'), now(),
  jsonb_build_array(
    jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'score', 7, 'placement', 1),
    jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'score', 3, 'placement', 2)),
  null, null, (select id from ids where name = 'key1')) as r2 \gset
select pg_temp.check((:'r2'::jsonb ->> 'duplicate')::boolean and :'r1'::jsonb ->> 'id' = :'r2'::jsonb ->> 'id', 'duplicate submission returns original');
select pg_temp.check((select count(*) = 1 from results), 'exactly one result stored');
select pg_temp.check((select status = 'official' from results), 'official immediately by default');

-- A failure part-way through leaves nothing behind (transactional).
select pg_temp.expect_error($$select public.submit_result((select id from ids where name = 'stb'), now(),
  jsonb_build_array(jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'score', 4, 'placement', 1),
                    jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'score', 4, 'placement', 1)),
  null, null, gen_random_uuid())$$, 'Draws are not permitted');
select pg_temp.expect_error($$select public.submit_result((select id from ids where name = 'stb'), now(),
  jsonb_build_array(jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'placement', 1)), null, null, gen_random_uuid())$$, 'participants');
select pg_temp.expect_error($$select public.submit_result((select id from ids where name = 'stb'), now() + interval '3 days',
  jsonb_build_array(jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'placement', 1),
                    jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'placement', 2)), null, null, gen_random_uuid())$$, 'future');
select pg_temp.check((select count(*) = 1 from results) and (select count(*) = 2 from result_participants), 'failed submissions wrote nothing');

-- Another user cannot reuse someone else's key.
select pg_temp.act_as('blake@house.test');
select pg_temp.expect_error($$select public.submit_result((select id from ids where name = 'stb'), now(),
  jsonb_build_array(jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'placement', 1),
                    jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'placement', 2)),
  null, null, (select id from ids where name = 'key1'))$$, 'Duplicate key');
-- Blake cannot void Alex's submission, and nobody can delete results.
select pg_temp.expect_error($$select public.void_result((select id from results limit 1), 'mine now')$$, 'Not permitted');
delete from results;
update results set notes = 'x';
select pg_temp.check((select count(*) = 1 from results), 'RLS: players cannot delete results');
select pg_temp.check((select count(*) = 1 from results where notes = 'first match'), 'direct update had no effect');

-- ---------------------------------------------------------------- corrections
select public.request_correction((select id from results limit 1), 'Score was 7-4, not 7-3');
select pg_temp.check((select count(*) = 1 from correction_requests), 'correction requested');

select pg_temp.act_as('admin@house.test');
select public.admin_update_result((select id from results limit 1), now() - interval '2 days',
  jsonb_build_array(
    jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'score', 7, 'placement', 1),
    jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'score', 4, 'placement', 2)),
  null, 'first match', 'Score corrected');
select public.review_correction((select id from correction_requests limit 1), true, 'Fixed');
select pg_temp.check((select revision = 2 from results), 'revision incremented');
select pg_temp.check((select count(*) = 1 from result_revisions where action = 'edit' and snapshot -> 'participants' @> '[{"score": 3}]'), 'previous state preserved');
select pg_temp.check((select score = 4 from result_participants where player_id = (select id from ids where name = 'blake')), 'participants replaced');
select pg_temp.check((select count(*) >= 1 from activity_events where type = 'correction'), 'correction appears in activity');
select pg_temp.check((select count(*) > 0 from audit_log where entity = 'results'), 'admin can read audit log');

select public.void_result((select id from results limit 1), 'Entered twice');
select pg_temp.check((select status = 'voided' and voided_at is not null from results), 'voided, not deleted');
select public.restore_result((select id from results limit 1), 'Mistake');
select pg_temp.check((select status = 'official' from results), 'restored');

-- Submitter undo within ten minutes.
select pg_temp.act_as('alex@house.test');
select public.submit_result((select id from ids where name = 'stb'), now(),
  jsonb_build_array(jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'score', 2, 'placement', 2),
                    jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'score', 5, 'placement', 1)), null, null, gen_random_uuid()) as r3 \gset
select public.void_result((:'r3'::jsonb ->> 'id')::uuid, 'Accidental');
select pg_temp.check((select status = 'voided' from results where id = (:'r3'::jsonb ->> 'id')::uuid), 'submitter undo');

-- Grand Prix linking: two races become children of the Grand Prix.
insert into ids values ('mk_race', (select c.id from categories c join games g on g.id = c.game_id where g.slug = 'mario-kart-8-deluxe' and c.slug = 'race'));
insert into ids values ('mk_gp', (select c.id from categories c join games g on g.id = c.game_id where g.slug = 'mario-kart-8-deluxe' and c.slug = 'grand-prix'));
select (public.submit_result((select id from ids where name = 'mk_race'), now(), jsonb_build_array(
  jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'placement', 1, 'absolutePosition', 2),
  jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'placement', 2, 'absolutePosition', 5)), null, null, gen_random_uuid()) ->> 'id') as race1 \gset
select (public.submit_result((select id from ids where name = 'mk_race'), now(), jsonb_build_array(
  jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'placement', 2, 'absolutePosition', 4),
  jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'placement', 1, 'absolutePosition', 1)), null, null, gen_random_uuid()) ->> 'id') as race2 \gset
select (public.submit_result((select id from ids where name = 'mk_gp'), now(), jsonb_build_array(
  jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'placement', 1, 'score', 27),
  jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'placement', 2, 'score', 25)), null, null, gen_random_uuid(),
  null, null, array[:'race1'::uuid, :'race2'::uuid]) ->> 'id') as gp \gset
select pg_temp.check((select count(*) = 2 from results where parent_result_id = :'gp'::uuid), 'races linked to the Grand Prix');
select pg_temp.act_as('blake@house.test');
select pg_temp.expect_error(format($$select public.submit_result(%L, now(), jsonb_build_array(
  jsonb_build_object('playerId', %L, 'placement', 1), jsonb_build_object('playerId', %L, 'placement', 2)), null, null, gen_random_uuid(), null, null, array[%L::uuid])$$,
  (select id from ids where name = 'mk_gp'), (select id from ids where name = 'alex'), (select id from ids where name = 'blake'), :'race1'), 'Linked results');
select pg_temp.act_as('alex@house.test');

-- ---------------------------------------------------------------- verification workflow
select pg_temp.act_as('admin@house.test');
update app_settings set verification_mode = 'opponent';
select pg_temp.act_as('alex@house.test');
select public.submit_result((select id from ids where name = 'stb'), now(),
  jsonb_build_array(jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'score', 9, 'placement', 1),
                    jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'score', 1, 'placement', 2)), null, null, gen_random_uuid()) as r4 \gset
select pg_temp.check(:'r4'::jsonb ->> 'status' = 'pending', 'pending when opponent confirmation enabled');
select pg_temp.expect_error(format($$select public.review_result(%L, 'confirm')$$, :'r4'::jsonb ->> 'id'), 'Not permitted');
select pg_temp.act_as('blake@house.test');
select pg_temp.check(public.review_result((:'r4'::jsonb ->> 'id')::uuid, 'confirm') = 'official', 'opponent confirmed');
select pg_temp.act_as('admin@house.test');
update app_settings set verification_mode = 'none';

-- ---------------------------------------------------------------- guests
reset role;
update profiles set is_active = true where email = 'stranger@house.test';
set role authenticated;
select pg_temp.act_as('stranger@house.test');
select pg_temp.act_as('admin@house.test');
update app_settings set guest_access = false;
select pg_temp.act_as('stranger@house.test');
select pg_temp.check((select count(*) = 0 from results), 'nothing visible when public viewing is off');
select pg_temp.act_as('admin@house.test');
update app_settings set guest_access = true;
select pg_temp.act_as('stranger@house.test');
select pg_temp.check((select count(*) > 0 from results) and (select bool_and(status = 'official') from results), 'guest sees official results only');
select pg_temp.expect_error($$select public.submit_result((select id from ids where name = 'stb'), now(), '[]', null, null, gen_random_uuid())$$, 'Not permitted');

-- ---------------------------------------------------------------- dynamic games without code
select pg_temp.act_as('admin@house.test');
insert into games (slug, name, display_order) values ('cornhole', 'Cornhole', 60);
select public.create_category((select id from games where slug = 'cornhole'), 'singles', 'Singles',
  '{"format":"head_to_head","minParticipants":2,"maxParticipants":2,"scoreRequired":true,"scoreMin":0,"scoreMax":21}') as cat \gset
select pg_temp.act_as('blake@house.test');
select public.submit_result(:'cat'::uuid, now(),
  jsonb_build_array(jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'score', 21, 'placement', 1),
                    jsonb_build_object('playerId', (select id from ids where name = 'casey'), 'score', 15, 'placement', 2)), null, null, gen_random_uuid());
select pg_temp.act_as('admin@house.test');
select public.add_rule_version(:'cat'::uuid, '{"format":"head_to_head","minParticipants":2,"maxParticipants":2,"scoreRequired":true,"scoreMin":0,"scoreMax":11}');
select pg_temp.check((select v.version = 1 from results r join category_rule_versions v on v.id = r.rule_version_id where r.category_id = :'cat'::uuid), 'old result keeps its rule version');
select pg_temp.check((select current_version = 2 from categories where id = :'cat'::uuid), 'new version current');
select pg_temp.expect_error($$delete from games where slug = 'cornhole'$$, 'foreign key');

-- ---------------------------------------------------------------- seasons and roles
insert into seasons (name, starts_at, ends_at) values ('Fall 2026', '2026-08-15', '2026-12-20');
select pg_temp.expect_error($$insert into seasons (name, starts_at, ends_at) values ('Overlap', '2026-12-01', '2027-01-10')$$, 'conflicting key');
select pg_temp.expect_error($$update profiles set role = 'player' where user_id = auth.uid()$$, 'own permission level');
update profiles set role = 'admin' where email = 'blake@house.test';
select pg_temp.check((select role = 'admin' from profiles where email = 'blake@house.test'), 'admin can promote another user');
update profiles set role = 'player' where email = 'blake@house.test';

-- Appearance preferences are per user.
select pg_temp.act_as('alex@house.test');
update appearance_preferences set accent = 'auburn-tigers' where user_id = auth.uid();
select pg_temp.act_as('blake@house.test');
update appearance_preferences set accent = 'volt', mode = 'light' where user_id = auth.uid();
select pg_temp.check((select count(*) = 1 from appearance_preferences), 'users only see their own preferences');
reset role;
select pg_temp.check((select accent from appearance_preferences p join auth.users u on u.id = p.user_id where u.email = 'alex@house.test') = 'auburn-tigers', 'alex keeps Auburn');
select pg_temp.check((select accent from appearance_preferences p join auth.users u on u.id = p.user_id where u.email = 'blake@house.test') = 'volt', 'blake keeps Volt');

-- ---------------------------------------------------------------- tournaments
set role authenticated;
select pg_temp.act_as('admin@house.test');
select public.create_tournament('December Cup', (select id from ids where name = 'stb'), 'single_elimination', 1, 'manual', 1, true, true, null,
  array[(select id from ids where name = 'alex'), (select id from ids where name = 'blake')],
  '[{"key":"W1-0","bracket":"W","round":1,"index":0,"a":{"type":"seed","seed":1},"b":{"type":"seed","seed":2}}]'::jsonb, true) as tid \gset
select pg_temp.act_as('alex@house.test');
select count(*) as before_count from results \gset
select public.submit_result((select id from ids where name = 'stb'), now(), jsonb_build_array(
  jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'score', 5, 'placement', 1),
  jsonb_build_object('playerId', (select id from ids where name = 'blake'), 'score', 2, 'placement', 2)), null, null, gen_random_uuid(),
  null, (select id from tournament_matches where tournament_id = :'tid'::uuid));
select pg_temp.check((select count(*) from results) = :before_count + 1, 'a tournament match is exactly one result');
select pg_temp.expect_error(format($$select public.create_tournament('x', %L, 'round_robin', 1, 'manual', 1, true, true, null, array[%L::uuid, %L::uuid], '[]', true)$$,
  (select id from ids where name = 'stb'), (select id from ids where name = 'alex'), (select id from ids where name = 'blake')), 'Not permitted');
select pg_temp.act_as('admin@house.test');
select public.set_tournament_status(:'tid'::uuid, 'complete', (select id from ids where name = 'alex'));
select pg_temp.check((select status = 'complete' and champion_player_id is not null from tournaments where id = :'tid'::uuid), 'tournament completed');
select pg_temp.expect_error(format($$select public.submit_result(%L, now(), jsonb_build_array(
  jsonb_build_object('playerId', %L, 'score', 5, 'placement', 1), jsonb_build_object('playerId', %L, 'score', 2, 'placement', 2)), null, null, gen_random_uuid(), null, %L)$$,
  (select id from ids where name = 'stb'), (select id from ids where name = 'alex'), (select id from ids where name = 'blake'), (select id from tournament_matches where tournament_id = :'tid'::uuid)), 'not active');

-- ---------------------------------------------------------------- function privileges (hardening)
select pg_temp.check(not has_function_privilege('anon', 'public.submit_result(uuid, timestamptz, jsonb, jsonb, text, uuid, uuid, uuid, uuid[], text)', 'execute'), 'anon cannot call submit_result');
select pg_temp.check(not has_function_privilege('authenticated', 'public.result_snapshot(uuid)', 'execute'), 'internal helpers are not exposed');
select pg_temp.check(not has_function_privilege('authenticated', 'public.bootstrap_admin(text, text)', 'execute'), 'bootstrap is not exposed');
select pg_temp.check(has_function_privilege('authenticated', 'public.is_admin()', 'execute'), 'policy helpers remain callable');

-- Visitors see only official results and cannot call the API.
reset role;
set role anon;
select pg_temp.act_as('');
select pg_temp.check((select bool_and(status = 'official') from results), 'visitors see official results only');
select pg_temp.expect_error($$select public.submit_result(gen_random_uuid(), now(), '[]', null, null, gen_random_uuid())$$, 'permission denied');
reset role;

-- ---------------------------------------------------------------- sign-up and approval
reset role;
insert into auth.users (email, raw_user_meta_data) values ('newbie@house.test', '{"display_name": "Newbie", "role": "admin"}');
select pg_temp.check((select role = 'guest' and not is_active and approval_status = 'pending' and requested_name = 'Newbie' from profiles where email = 'newbie@house.test'), 'sign-up is pending; metadata role ignored');
set role authenticated;
select pg_temp.act_as('newbie@house.test');
select pg_temp.expect_error($$select public.submit_result((select id from ids where name = 'stb'), now(), '[]', null, null, gen_random_uuid())$$, 'Not permitted');
select pg_temp.expect_error($$select public.approve_account(auth.uid())$$, 'Not permitted');
select pg_temp.expect_error($$select public.create_my_player('Me')$$, 'Not permitted');
select pg_temp.act_as('alex@house.test');
select pg_temp.expect_error(format($$select public.approve_account(%L)$$, (select user_id from profiles where email = 'newbie@house.test')), 'Not permitted');
select pg_temp.act_as('admin@house.test');
select public.approve_account((select user_id from profiles where email = 'newbie@house.test'));
select pg_temp.check((select p.role = 'player' and p.is_active and p.approval_status = 'approved' and pl.display_name = 'Newbie' and pl.slug = 'newbie'
  from profiles p join players pl on pl.id = p.player_id where p.email = 'newbie@house.test'), 'approval creates the player profile');
select pg_temp.expect_error($$select public.approve_account(auth.uid())$$, 'own permission level');
reset role;
insert into auth.users (email, raw_user_meta_data) values ('spam@house.test', '{"display_name": "Spam"}');
set role authenticated;
select pg_temp.act_as('admin@house.test');
select public.reject_account((select user_id from profiles where email = 'spam@house.test'));
select pg_temp.check((select approval_status = 'rejected' and not is_active from profiles where email = 'spam@house.test'), 'rejected');
-- Admin without a player can create their own; duplicate slugs get a suffix.
select pg_temp.check((select player_id is not null from profiles where user_id = auth.uid()), 'admin bootstrap created a player');
reset role;
update profiles set player_id = null where email = 'admin@house.test';
set role authenticated;
select pg_temp.act_as('admin@house.test');
select public.create_my_player('Newbie');
select pg_temp.check((select pl.slug = 'newbie-2' from profiles p join players pl on pl.id = p.player_id where p.email = 'admin@house.test'), 'unique slug');
select pg_temp.expect_error($$select public.create_my_player('Again')$$, 'already have');
reset role;

-- ---------------------------------------------------------------- record photos
set role authenticated;
select pg_temp.act_as('admin@house.test');
insert into games (slug, name) values ('tm-test', 'TM test');
select public.create_category((select id from games where slug = 'tm-test'), 'a01', 'A01',
  '{"format":"fastest_time","minParticipants":1,"maxParticipants":1,"decimals":3,"contributesToRatings":false,"requireRecordProof":true}') as tmcat \gset
select pg_temp.act_as('alex@house.test');
select pg_temp.expect_error(format($$select public.submit_result(%L, now(), jsonb_build_array(jsonb_build_object('playerId', %L, 'timeMs', 42000, 'placement', 1)), null, null, gen_random_uuid())$$,
  :'tmcat', (select id from ids where name = 'alex')), 'new record');
select pg_temp.expect_error(format($$select public.submit_result(%L, now(), jsonb_build_array(jsonb_build_object('playerId', %L, 'timeMs', 42000, 'placement', 1)), null, null, gen_random_uuid(), null, null, null, 'someone-else/x.jpg')$$,
  :'tmcat', (select id from ids where name = 'alex')), 'new record');
select public.submit_result(:'tmcat', now(), jsonb_build_array(jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'timeMs', 42000, 'placement', 1)),
  null, null, gen_random_uuid(), null, null, null, auth.uid()::text || '/proof.jpg');
-- A slower time is not a record and needs no photo; a tie does.
select public.submit_result(:'tmcat', now(), jsonb_build_array(jsonb_build_object('playerId', (select id from ids where name = 'alex'), 'timeMs', 43000, 'placement', 1)), null, null, gen_random_uuid());
select pg_temp.expect_error(format($$select public.submit_result(%L, now(), jsonb_build_array(jsonb_build_object('playerId', %L, 'timeMs', 42000, 'placement', 1)), null, null, gen_random_uuid())$$,
  :'tmcat', (select id from ids where name = 'alex')), 'new record');
select pg_temp.check((select count(*) = 2 and count(proof_path) = 1 from results where category_id = :'tmcat'::uuid), 'record stored with its photo');
reset role;

-- ---------------------------------------------------------------- Trackmania campaign tracks
select pg_temp.check((select count(*) >= 100 from categories c join games g on g.id = c.game_id where g.slug = 'trackmania' and c.group_label like '% 2026'), 'campaign tracks created');
select pg_temp.check((select count(*) = 25 from categories where group_label = 'Fall 2026'), '25 tracks per campaign');
select pg_temp.check((select name = 'Fall 2026 - 07' from categories where slug = 'fall-2026-07'), 'track naming');
select pg_temp.check(public.ensure_trackmania_campaigns() = 0, 'idempotent');
select pg_temp.check((select count(*) = 0 from results r join categories c on c.id = r.category_id where c.group_label is not null), 'no preset results');
