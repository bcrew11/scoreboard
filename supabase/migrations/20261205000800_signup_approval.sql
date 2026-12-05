-- In-app sign-up with administrator approval.
-- Anyone may create an account from the sign-in page. It starts as a pending,
-- inactive guest (read-only, like a visitor) until an administrator approves it
-- in Administration → Players, which creates or links the player profile.
-- Invited emails are approved automatically.

alter table public.profiles add column if not exists requested_name text check (char_length(requested_name) <= 40);
alter table public.profiles add column if not exists approval_status text not null default 'approved'
  check (approval_status in ('pending', 'approved', 'rejected'));
alter table public.profiles add column if not exists created_via text not null default 'invitation'
  check (created_via in ('invitation', 'signup', 'setup'));

-- A unique slug for a new player derived from a display name.
create or replace function public.unique_player_slug(p_name text) returns text
language plpgsql stable security definer set search_path = public as $$
declare base text := left(trim(both '-' from regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g')), 34);
        candidate text; n integer := 1;
begin
  if base = '' then base := 'player'; end if;
  candidate := base;
  while exists (select 1 from public.players where slug = candidate) loop
    n := n + 1; candidate := base || '-' || n;
  end loop;
  return candidate;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invitations; requested text;
begin
  -- Only the display name is taken from sign-up metadata; never a role.
  requested := nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40), '');
  select * into inv from public.invitations
   where email = lower(new.email) and accepted_at is null and expires_at > now()
   order by created_at desc limit 1;
  if found then
    insert into public.profiles (user_id, role, player_id, email, is_active, approval_status, requested_name, created_via)
    values (new.id, inv.role, inv.player_id, lower(new.email), true, 'approved', requested, 'invitation');
    update public.invitations set accepted_at = now() where id = inv.id;
  else
    insert into public.profiles (user_id, role, email, is_active, approval_status, requested_name, created_via)
    values (new.id, 'guest', lower(new.email), false, 'pending', requested, 'signup');
  end if;
  insert into public.appearance_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- Approve a pending account: link an existing player or create one from the requested name.
create or replace function public.approve_account(p_user_id uuid, p_player_id uuid default null, p_role public.app_role default 'player', p_display_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare pr public.profiles; pid uuid := p_player_id; name text;
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  if p_user_id = auth.uid() then raise exception 'You cannot change your own permission level' using errcode = '42501'; end if;
  select * into pr from public.profiles where user_id = p_user_id for update;
  if not found then raise exception 'Unknown account' using errcode = '22023'; end if;
  if pid is null and p_role <> 'guest' then
    name := coalesce(nullif(trim(p_display_name), ''), pr.requested_name, split_part(pr.email, '@', 1));
    insert into public.players (display_name, slug) values (left(name, 40), public.unique_player_slug(name)) returning id into pid;
  end if;
  update public.profiles set role = p_role, is_active = true, player_id = pid, approval_status = 'approved' where user_id = p_user_id;
  return pid;
end $$;

create or replace function public.reject_account(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  if p_user_id = auth.uid() then raise exception 'You cannot change your own permission level' using errcode = '42501'; end if;
  update public.profiles set is_active = false, role = 'guest', approval_status = 'rejected' where user_id = p_user_id;
end $$;

-- A member (including an administrator) without a player profile can create their own.
create or replace function public.create_my_player(p_display_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid; name text := left(trim(coalesce(p_display_name, '')), 40);
begin
  if not public.is_member() then raise exception 'Not permitted' using errcode = '42501'; end if;
  if public.my_player_id() is not null then raise exception 'You already have a player profile' using errcode = '22023'; end if;
  if name = '' then raise exception 'Display name is required' using errcode = '22023'; end if;
  insert into public.players (display_name, slug) values (name, public.unique_player_slug(name)) returning id into pid;
  update public.profiles set player_id = pid where user_id = auth.uid();
  return pid;
end $$;

-- The profile guard must allow a member to link the player they just created.
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.role is distinct from old.role or new.is_active is distinct from old.is_active or new.approval_status is distinct from old.approval_status then
    if not public.is_admin() then raise exception 'Only administrators can change roles' using errcode = '42501'; end if;
    if new.user_id = auth.uid() then raise exception 'You cannot change your own permission level' using errcode = '42501'; end if;
  end if;
  if new.player_id is distinct from old.player_id and not public.is_admin()
     and not (new.user_id = auth.uid() and old.player_id is null and public.is_member()) then
    raise exception 'Only administrators can change linked players' using errcode = '42501';
  end if;
  if new.user_id is distinct from old.user_id then raise exception 'user_id is immutable' using errcode = '42501'; end if;
  return new;
end $$;

revoke execute on function public.unique_player_slug(text) from public, anon, authenticated;
grant execute on function public.approve_account(uuid, uuid, public.app_role, text), public.reject_account(uuid), public.create_my_player(text) to authenticated;
