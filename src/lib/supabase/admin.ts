import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client. Bypasses RLS, so it is used only inside server actions
 * after the caller has been verified as an administrator, and only for the
 * Auth Admin API (inviting users). Never import this from client code.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set (required for invitations).");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
