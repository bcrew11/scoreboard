import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { DEFAULT_APPEARANCE, type AppearancePrefs } from "@/lib/theme/presets";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type Role = "guest" | "player" | "admin";

export interface AppSettings {
  guestAccess: boolean;
  verificationMode: "none" | "opponent" | "admin";
  timezone: string;
  championship: { minContestsPerGame: number; minGames: number; minCategoriesPerGame: number; weights: Record<string, number>; eligibleGameIds: string[] | null };
  milestones: { victoryThresholds: number[]; streakThresholds: number[]; ratingThresholds: number[] };
  display: { rotate: boolean; intervalSeconds: number };
}

export interface Viewer {
  userId: string;
  email: string | null;
  role: Role;
  active: boolean;
  playerId: string | null;
  canView: boolean;
  isMember: boolean;
  isAdmin: boolean;
  appearance: AppearancePrefs;
  settings: AppSettings;
}

const DEFAULT_SETTINGS: AppSettings = {
  guestAccess: false,
  verificationMode: "none",
  timezone: "America/Chicago",
  championship: { minContestsPerGame: 3, minGames: 2, minCategoriesPerGame: 1, weights: {}, eligibleGameIds: null },
  milestones: { victoryThresholds: [1, 10, 25, 50, 100], streakThresholds: [5, 10], ratingThresholds: [1600, 1700, 1800] },
  display: { rotate: true, intervalSeconds: 20 },
};

/** The signed-in user with role, linked player, settings and appearance. Cached per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const [{ data: profile }, { data: prefs }, { data: settings }] = await Promise.all([
    supabase.from("profiles").select("role, is_active, player_id, email").eq("user_id", auth.user.id).maybeSingle(),
    supabase.from("appearance_preferences").select("*").eq("user_id", auth.user.id).maybeSingle(),
    supabase.from("app_settings").select("*").maybeSingle(),
  ]);
  const role = (profile?.role ?? "guest") as Role;
  const active = Boolean(profile?.is_active);
  const s: AppSettings = settings
    ? {
        guestAccess: settings.guest_access,
        verificationMode: settings.verification_mode,
        timezone: settings.timezone,
        championship: { ...DEFAULT_SETTINGS.championship, ...settings.championship },
        milestones: { ...DEFAULT_SETTINGS.milestones, ...settings.milestones },
        display: { ...DEFAULT_SETTINGS.display, ...settings.display },
      }
    : DEFAULT_SETTINGS;
  const isMember = active && (role === "player" || role === "admin");
  return {
    userId: auth.user.id,
    email: auth.user.email ?? null,
    role,
    active,
    playerId: profile?.player_id ?? null,
    isMember,
    isAdmin: active && role === "admin",
    canView: isMember || (active && role === "guest" && s.guestAccess),
    settings: s,
    appearance: prefs
      ? {
          mode: prefs.mode,
          accent: prefs.accent,
          customAccent: prefs.custom_accent,
          customSecondary: prefs.custom_secondary,
          swapAccents: prefs.swap_accents,
          motion: prefs.motion,
        }
      : DEFAULT_APPEARANCE,
  };
});

export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/login");
  if (!v.canView) redirect("/login?error=no-access");
  return v;
}

export async function requireMember(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.isMember) redirect("/?error=read-only");
  return v;
}

export async function requireAdmin(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/admin/login");
  if (!v.isAdmin) redirect("/admin/login?error=not-admin");
  return v;
}
