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
  const { data: profile } = await supabase.from("profiles").select("role, is_active").eq("user_id", data.user.id).maybeSingle();
  if (!profile?.is_active) { await supabase.auth.signOut(); return { error: "This account is not active. Ask an administrator for an invitation." }; }
  if (admin && profile.role !== "admin") { await supabase.auth.signOut(); return { error: "This account does not have administrator access." }; }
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
