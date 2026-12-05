"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember, requireSignedIn } from "@/lib/data/viewer";
import { createClient } from "@/lib/supabase/server";
import { ACCENTS, TEAMS } from "@/lib/theme/presets";
import type { ActionResult } from "./results";

const ids = new Set(["custom", ...ACCENTS.map((a) => a.id), ...TEAMS.map((t) => t.id)]);
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable();
const schema = z.object({
  mode: z.enum(["dark", "light", "system"]),
  accent: z.string().refine((v) => ids.has(v), "Unknown accent"),
  customAccent: hex,
  customSecondary: hex,
  swapAccents: z.boolean(),
  motion: z.enum(["system", "reduce", "full"]),
});

/** Saves appearance to the signed-in user's own row only (RLS enforces it too). */
export async function saveAppearance(input: z.infer<typeof schema>): Promise<ActionResult> {
  const viewer = await requireSignedIn();
  const v = schema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Invalid appearance." };
  if (v.data.accent === "custom" && !v.data.customAccent) return { ok: false, error: "Enter a valid HEX color, e.g. #8CB8F8." };
  const supabase = await createClient();
  const { error } = await supabase.from("appearance_preferences").upsert({
    user_id: viewer.userId, mode: v.data.mode, accent: v.data.accent, custom_accent: v.data.customAccent, custom_secondary: v.data.customSecondary,
    swap_accents: v.data.swapAccents, motion: v.data.motion,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function updateProfile(displayName: string, avatarPath?: string | null): Promise<ActionResult> {
  await requireMember();
  const name = z.string().trim().min(1).max(40).safeParse(displayName);
  if (!name.success) return { ok: false, error: "Display name must be 1–40 characters." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_profile", { p_display_name: name.data, p_avatar_path: avatarPath ?? null });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
}

/** Create and link a player profile for a member who has none (for example the first administrator). */
export async function createMyPlayer(displayName: string): Promise<ActionResult> {
  await requireMember();
  const name = z.string().trim().min(1).max(40).safeParse(displayName);
  if (!name.success) return { ok: false, error: "Display name must be 1–40 characters." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_my_player", { p_display_name: name.data });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
