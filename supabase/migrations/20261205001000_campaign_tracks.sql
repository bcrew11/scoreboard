-- Category groups (e.g. Trackmania campaigns) and automatic Trackmania campaign tracks.
-- Each official seasonal campaign has 25 tracks named "<Season> <Year> - NN".
-- Tracks are added from Winter 2026 up to the campaign currently running;
-- no results or records are created.

alter table public.categories add column if not exists group_label text check (char_length(group_label) <= 60);
alter table public.categories add column if not exists group_order integer not null default 0;
create index if not exists categories_group on public.categories (game_id, group_order desc, display_order);

create or replace function public.ensure_trackmania_campaigns() returns integer
language plpgsql security definer set search_path = public as $$
declare
  gid uuid;
  seasons text[] := array['Winter', 'Spring', 'Summer', 'Fall'];
  y integer; q integer; starts date; label text; slug_base text; cid uuid; n integer; created integer := 0;
  rules jsonb := '{"format":"fastest_time","minParticipants":1,"maxParticipants":1,"decimals":3,"contributesToRatings":false,
    "ratingScope":"category","minContestsForRanking":1,"requireRecordProof":true,"labels":{"time":"Time"}}';
begin
  select id into gid from public.games where slug = 'trackmania';
  if gid is null then return 0; end if;
  for y in 2026 .. extract(year from now())::int loop
    for q in 1 .. 4 loop
      -- Winter 2026 launched late (27 January); campaigns otherwise start on the first day of each quarter.
      starts := case when y = 2026 and q = 1 then date '2026-01-27' else make_date(y, (q - 1) * 3 + 1, 1) end;
      exit when starts > now()::date;
      label := seasons[q] || ' ' || y;
      continue when exists (select 1 from public.categories where game_id = gid and group_label = label);
      slug_base := lower(seasons[q]) || '-' || y;
      for n in 1 .. 25 loop
        insert into public.categories (game_id, slug, name, display_order, group_label, group_order)
        values (gid, slug_base || '-' || lpad(n::text, 2, '0'), label || ' - ' || lpad(n::text, 2, '0'), n, label, y * 10 + q)
        on conflict (game_id, slug) do nothing
        returning id into cid;
        if cid is not null then
          insert into public.category_rule_versions (category_id, version, format, rules) values (cid, 1, 'fastest_time', rules);
          created := created + 1;
        end if;
      end loop;
    end loop;
  end loop;
  return created;
end $$;

-- Idempotent and only ever adds campaigns that have already started, so it is
-- safe for the app to call whenever it notices the current campaign is missing.
revoke execute on function public.ensure_trackmania_campaigns() from public;
grant execute on function public.ensure_trackmania_campaigns() to anon, authenticated;

select public.ensure_trackmania_campaigns();
