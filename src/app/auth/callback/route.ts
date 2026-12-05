import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Exchanges the code from an invitation, magic link or password-reset email for a session. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const type = url.searchParams.get("type");
  if (!code) return NextResponse.redirect(new URL("/login?error=link-expired", url.origin));
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL("/login?error=link-expired", url.origin));
  return NextResponse.redirect(new URL(type === "invite" || type === "recovery" ? "/auth/set-password" : "/", url.origin));
}
