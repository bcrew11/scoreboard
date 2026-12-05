"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const creds = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(8).max(200) });

export type LoginState = { error: string | null };

function safeNext(next: unknown, fallback: string) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

export async function login(_: LoginState, fd: FormData): Promise<LoginState> {
  const parsed = creds.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { error: "Enter your email and password." };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) return { error: "Incorrect email or password." };
  const admin = fd.get("admin") === "1";
  const { data: profile } = await supabase.from("profiles").select("role, is_active, approval_status").eq("user_id", data.user.id).maybeSingle();
  if (profile?.approval_status === "rejected") { await supabase.auth.signOut(); return { error: "This account was not approved. Ask the house administrator." }; }
  // Pending accounts stay signed in and can view; the app shows that approval is awaited.
  if (!profile?.is_active && profile?.approval_status !== "pending") { await supabase.auth.signOut(); return { error: "This account has been deactivated. Ask the house administrator." }; }
  if (admin && profile?.role !== "admin") { await supabase.auth.signOut(); return { error: "This account does not have administrator access." }; }
  redirect(safeNext(fd.get("next"), admin ? "/admin" : "/"));
}

export async function sendMagicLink(_: LoginState, fd: FormData): Promise<LoginState> {
  const email = z.string().trim().toLowerCase().email().safeParse(fd.get("email"));
  if (!email.success) return { error: "Enter a valid email." };
  const supabase = await createClient();
  // shouldCreateUser: false — only existing (invited) accounts can sign in.
  await supabase.auth.signInWithOtp({ email: email.data, options: { shouldCreateUser: false, emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/auth/callback` } });
  return { error: "If that email belongs to an account, a sign-in link is on its way." };
}

const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(40, "Use 40 characters or fewer."),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  password: z.string().min(10, "Use at least 10 characters.").max(200),
});

/**
 * Self sign-up. The account is created pending; an administrator approves it
 * in Administration → Players. Only the display name is passed as metadata —
 * the database ignores anything else when assigning the role.
 */
export async function signup(_: LoginState, fd: FormData): Promise<LoginState> {
  const parsed = signupSchema.safeParse({ name: fd.get("name"), email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { display_name: parsed.data.name }, emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/auth/callback` },
  });
  if (error) return { error: error.message.includes("registered") ? "An account with that email already exists. Sign in instead." : error.message };
  if (!data.session) return { error: "Account created. Check your email to confirm it, then sign in." };
  redirect("/?welcome=1");
}
