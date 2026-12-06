-- Avatars are shown on a site anyone with the link can view, so serve them from
-- stable public URLs: no signing round trip per page, and browsers can cache
-- them (each upload has a unique path). Listing and writing stay restricted.
do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    raise notice 'storage schema not present; skipping';
    return;
  end if;
  execute $q$update storage.buckets set public = true where id = 'avatars'$q$;
end $$;
