-- Avatar and game image storage (Supabase Storage). Skipped when the storage
-- schema is not present (e.g. plain Postgres used for tests).
do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    raise notice 'storage schema not present; skipping storage setup';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('game-images', 'game-images', false, 2097152, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
  on conflict (id) do nothing;

  execute $p$create policy "viewers read avatars" on storage.objects for select to authenticated
    using (bucket_id in ('avatars', 'game-images') and public.can_view())$p$;
  -- Players may upload only into a folder named after their own player id.
  execute $p$create policy "players write own avatar" on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = public.my_player_id()::text)$p$;
  execute $p$create policy "players update own avatar" on storage.objects for update to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = public.my_player_id()::text)$p$;
  execute $p$create policy "admins manage images" on storage.objects for all to authenticated
    using (bucket_id in ('avatars', 'game-images') and public.is_admin())
    with check (bucket_id in ('avatars', 'game-images') and public.is_admin())$p$;
end $$;
