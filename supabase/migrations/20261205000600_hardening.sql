-- Hardening after the Supabase security advisor review.
-- PostgreSQL grants EXECUTE on new functions to PUBLIC, so revoking from anon
-- alone is not enough. Start from nothing and grant only what is needed.

revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

-- Helpers used inside row-level security policies (evaluated as the signed-in user).
grant execute on function public.is_admin(), public.is_member(), public.can_view(), public.my_player_id(), public.current_role_name() to authenticated;

-- The application API. Every function checks the caller's role itself.
grant execute on function
  public.submit_result(uuid, timestamptz, jsonb, jsonb, text, uuid, uuid, uuid, uuid[]),
  public.admin_update_result(uuid, timestamptz, jsonb, jsonb, text, text),
  public.void_result(uuid, text),
  public.restore_result(uuid, text),
  public.review_result(uuid, text, text),
  public.request_correction(uuid, text, jsonb),
  public.review_correction(uuid, boolean, text),
  public.add_rule_version(uuid, jsonb),
  public.create_category(uuid, text, text, jsonb, text, integer),
  public.replace_derived_caches(jsonb, jsonb, jsonb, jsonb),
  public.integrity_report(),
  public.create_tournament(text, uuid, public.tournament_format, integer, text, integer, boolean, boolean, text, uuid[], jsonb, boolean),
  public.set_tournament_status(uuid, text, uuid),
  public.update_my_profile(text, text)
to authenticated;
-- Trigger functions, result_snapshot, write_result_rows, hit_rate_limit and
-- bootstrap_admin stay uncallable through the API (triggers and SECURITY
-- DEFINER callers do not need EXECUTE).

alter function public.touch_updated_at() set search_path = public;
alter function public.forbid_delete() set search_path = public;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'extensions') then
    alter extension btree_gist set schema extensions;
  end if;
end $$;
