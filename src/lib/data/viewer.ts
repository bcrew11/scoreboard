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
  /** False for visitors who are not signed in (public, read-only viewing). */
  signedIn: boolean;
  /** Empty string for visitors who are not signed in. */
  userId: string;
  email: string | null;
  role: Role;
  active: boolean;
  playerId: string | null;
  /** "pending" while a self-registered account awaits administrator approval. */
  approvalStatus: "pending" | "approved" | "rejected" | null;
  requestedName: string | null;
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

function mapSettings(settings: Record<string, any> | null): AppSettings { // eslint-disable-line @typescript-eslint/no-explicit-any
  return settings
    ? {
        guestAccess: settings.guest_access,
        verificationMode: settings.verification_mode,
        timezone: settings.timezone,
        championship: { ...DEFAULT_SETTINGS.championship, ...settings.championship },
        milestones: { ...DEFAULT_SETTINGS.milestones, ...settings.milestones },
        display: { ...DEFAULT_SETTINGS.display, ...settings.display },
      }
    : DEFAULT_SETTINGS;
}

/**
 * Everyone who opens the site: the signed-in user with role, linked player,
 * settings and appearance, or a read-only visitor. Cached per request.
 */
export const getAccess = cache(async (): Promise<Viewer | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  // Settings are needed either way: start reading them while the session is checked.
  const settingsQuery = supabase.from("app_settings").select("*").maybeSingle();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) {
    const { data: settings } = await settingsQuery;
    const s = mapSettings(settings);
    return {
      signedIn: false, userId: "", email: null, role: "guest", active: false, playerId: null, approvalStatus: null, requestedName: null,
      isMember: false, isAdmin: false, canView: s.guestAccess, settings: s, appearance: DEFAULT_APPEARANCE,
    };
  }
  const [{ data: profile }, { data: prefs }, { data: settings }] = await Promise.all([
    supabase.from("profiles").select("role, is_active, player_id, email, approval_status, requested_name").eq("user_id", userId).maybeSingle(),
    supabase.from("appearance_preferences").select("*").eq("user_id", userId).maybeSingle(),
    settingsQuery,
  ]);
  const role = (profile?.role ?? "guest") as Role;
  const active = Boolean(profile?.is_active);
  const s = mapSettings(settings);
  const isMember = active && (role === "player" || role === "admin");
  return {
    signedIn: true,
    userId,
    email: (typeof auth?.claims?.email === "string" && auth.claims.email) || profile?.email || null,
    role,
    active,
    playerId: profile?.player_id ?? null,
    approvalStatus: profile?.approval_status ?? null,
    requestedName: profile?.requested_name ?? null,
    isMember,
    isAdmin: active && role === "admin",
    canView: isMember || s.guestAccess,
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

/** The signed-in user only (null for visitors). */
export async function getViewer(): Promise<Viewer | null> {
  const v = await getAccess();
  return v?.signedIn ? v : null;
}

/** Anyone allowed to view: members, and visitors while public viewing is on. */
export async function requireViewer(): Promise<Viewer> {
  const v = await getAccess();
  if (!v) redirect("/setup");
  if (!v.canView) redirect(v.signedIn ? "/login?error=no-access" : "/login");
  return v;
}

/** A signed-in user of any role (for personal settings). */
export async function requireSignedIn(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/login");
  return v;
}

/** A player or administrator: required for every change. */
export async function requireMember(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/login");
  if (!v.isMember) redirect("/?error=read-only");
  return v;
}

export async function requireAdmin(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/admin/login");
  if (!v.isAdmin) redirect("/admin/login?error=not-admin");
  return v;
}
