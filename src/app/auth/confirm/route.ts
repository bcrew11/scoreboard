import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Server-side email link verification (invitations, magic links, password
 * resets). Supabase email templates point here with token_hash and type; see README.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  if (!tokenHash || !type) return NextResponse.redirect(new URL("/login?error=link-expired", url.origin));
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) return NextResponse.redirect(new URL("/login?error=link-expired", url.origin));
  return NextResponse.redirect(new URL(type === "invite" || type === "recovery" ? "/auth/set-password" : "/", url.origin));
}
