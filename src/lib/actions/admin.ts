"use server";
/**
 * Administrative actions. Every action re-checks the administrator role on the
 * server; row-level security enforces the same rules in the database.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { loadData } from "@/lib/data/load";
import { requireAdmin } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { categoryRulesSchema } from "@/lib/domain/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
function back(path: string, msg?: string, isError = false): never {
  revalidatePath("/", "layout");
  redirect(msg ? `${path}${path.includes("?") ? "&" : "?"}${isError ? "error" : "ok"}=${encodeURIComponent(msg)}` : path);
}
async function db() { await requireAdmin(); return createClient(); }

// ---------------------------------------------------------------- players and accounts

export async function createPlayer(fd: FormData) {
  const supabase = await db();
  const name = z.string().min(1).max(40).safeParse(str(fd, "name"));
  if (!name.success) back("/admin/players", "Display name must be 1–40 characters.", true);
  const { error } = await supabase.from("players").insert({ display_name: name.data, slug: slugify(str(fd, "slug") || name.data!), joined_at: str(fd, "joined") || undefined });
  back("/admin/players", error ? error.message : "Player created.", Boolean(error));
}

export async function updatePlayer(fd: FormData) {
  const supabase = await db();
  const id = str(fd, "id");
  const { error } = await supabase.from("players").update({ display_name: str(fd, "name"), slug: slugify(str(fd, "slug")), joined_at: str(fd, "joined") }).eq("id", id);
  back("/admin/players", error ? error.message : "Player updated.", Boolean(error));
}

export async function setPlayerArchived(fd: FormData) {
  const supabase = await db();
  const archived = str(fd, "archived") === "1";
  const { error } = await supabase.from("players").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", str(fd, "id"));
  back("/admin/players", error ? error.message : archived ? "Player archived. Their history is kept." : "Player restored.", Boolean(error));
}

/** Invite by email using the Supabase Auth Admin API. The invitation row grants the role on first sign-in. */
export async function inviteUser(fd: FormData) {
  const viewer = await requireAdmin();
  const email = z.string().trim().toLowerCase().email().safeParse(str(fd, "email"));
  const role = z.enum(["guest", "player", "admin"]).safeParse(str(fd, "role"));
  if (!email.success || !role.success) back("/admin/players", "Enter a valid email and role.", true);
  const playerId = str(fd, "player") || null;
  const supabase = await createClient();
  const { error } = await supabase.from("invitations").insert({ email: email.data, role: role.data, player_id: playerId, created_by: viewer.userId });
  if (error) back("/admin/players", error.message, true);
  let problem: string | null = null;
  try {
    const admin = createAdminClient();
    const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email.data, { redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/auth/set-password` });
    if (inviteError) problem = `Invitation saved, but the email could not be sent: ${inviteError.message}`;
  } catch (e) {
    problem = `Invitation saved. ${e instanceof Error ? e.message : ""} Create the user in Supabase Auth to complete it.`;
  }
  back("/admin/players", problem ?? `Invitation sent to ${email.data}.`, Boolean(problem));
}

export async function updateAccount(fd: FormData) {
  const viewer = await requireAdmin();
  const userId = str(fd, "user");
  const role = z.enum(["guest", "player", "admin"]).parse(str(fd, "role"));
  const active = str(fd, "active") === "1";
  if (userId === viewer.userId) back("/admin/players", "You cannot change your own role or activation.", true);
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ role, is_active: active, player_id: str(fd, "player") || null }).eq("user_id", userId);
  back("/admin/players", error ? error.message : "Account updated.", Boolean(error));
}

// ---------------------------------------------------------------- games and categories

const gameSchema = z.object({
  name: z.string().min(1).max(60), description: z.string().max(500), icon: z.string().max(40),
  weight: z.coerce.number().min(0).max(100), include: z.boolean(),
});

export async function saveGame(fd: FormData) {
  const supabase = await db();
  const v = gameSchema.safeParse({ name: str(fd, "name"), description: str(fd, "description"), icon: str(fd, "icon"), weight: str(fd, "weight") || 1, include: fd.get("include") === "on" });
  if (!v.success) back("/admin/games", v.error.issues[0]?.message ?? "Invalid game.", true);
  const row = { name: v.data!.name, description: v.data!.description || null, icon: v.data!.icon || null, weight: v.data!.weight, include_in_overall: v.data!.include };
  const id = str(fd, "id");
  if (id) {
    const { error } = await supabase.from("games").update(row).eq("id", id);
    back(`/admin/games/${id}`, error ? error.message : "Game saved.", Boolean(error));
  }
  const { count } = await supabase.from("games").select("id", { count: "exact", head: true });
  const { data, error } = await supabase.from("games").insert({ ...row, slug: slugify(v.data!.name), display_order: ((count ?? 0) + 1) * 10 }).select("id").single();
  if (error) back("/admin/games", error.message, true);
  back(`/admin/games/${data!.id}`, "Game created. Add a category to start entering results.");
}

export async function moveGame(fd: FormData) {
  const supabase = await db();
  const { data: games } = await supabase.from("games").select("id, display_order").order("display_order");
  const list = games ?? [];
  const i = list.findIndex((g) => g.id === str(fd, "id"));
  const j = i + (str(fd, "dir") === "up" ? -1 : 1);
  if (i < 0 || j < 0 || j >= list.length) back("/admin/games");
  [list[i], list[j]] = [list[j]!, list[i]!];
  for (const [k, g] of list.entries()) await supabase.from("games").update({ display_order: (k + 1) * 10 }).eq("id", g.id);
  back("/admin/games");
}

export async function setGameArchived(fd: FormData) {
  const supabase = await db();
  const archived = str(fd, "archived") === "1";
  const { error } = await supabase.from("games").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", str(fd, "id"));
  back("/admin/games", error ? error.message : archived ? "Game archived; its history is kept." : "Game restored.", Boolean(error));
}

/** Deletion only succeeds for games without results (the database refuses otherwise). */
export async function deleteGame(fd: FormData) {
  const supabase = await db();
  const id = str(fd, "id");
  const { count } = await supabase.from("results").select("id, categories!inner(game_id)", { count: "exact", head: true }).eq("categories.game_id", id);
  if ((count ?? 0) > 0) back("/admin/games", "This game has results. Archive it instead.", true);
  const { error } = await supabase.from("games").delete().eq("id", id);
  back("/admin/games", error ? "This game is in use. Archive it instead." : "Game removed.", Boolean(error));
}

function rulesFromForm(fd: FormData) {
  const n = (k: string) => (str(fd, k) === "" ? null : Number(str(fd, k)));
  const format = str(fd, "format");
  const solo = ["highest_score", "lowest_score", "fastest_time"].includes(format);
  const two = format === "head_to_head" || format === "outcome_only";
  return categoryRulesSchema.safeParse({
    format,
    minParticipants: solo ? 1 : two ? 2 : n("minParticipants") ?? 2,
    maxParticipants: solo ? 1 : two ? 2 : n("maxParticipants") ?? 8,
    minTeams: n("minTeams") ?? 2, maxTeams: n("maxTeams") ?? 2, minTeamSize: n("minTeamSize") ?? 1, maxTeamSize: n("maxTeamSize") ?? 4,
    scoreRequired: fd.get("scoreRequired") === "on" || (format === "multiplayer_placement" && str(fd, "placementFrom") === "score"), allowDraws: fd.get("allowDraws") === "on",
    scoreMin: n("scoreMin"), scoreMax: n("scoreMax"), unit: str(fd, "unit"), decimals: n("decimals") ?? (format === "fastest_time" ? 3 : 0),
    trackAbsolutePosition: fd.get("trackAbsolutePosition") === "on",
    placementFrom: format === "multiplayer_placement" && str(fd, "placementFrom") === "score" ? "score" : "order",
    requireRecordProof: solo && fd.get("requireRecordProof") === "on",
    countsInHeadToHead: fd.get("countsInHeadToHead") === "on",
    hideInEntry: fd.get("hideInEntry") === "on",
    sessionRacesCategory: str(fd, "sessionRacesCategory") || null,
    contributesToRecords: fd.get("contributesToRecords") === "on", establishesRecords: fd.get("establishesRecords") === "on",
    contributesToRatings: !solo && fd.get("contributesToRatings") === "on", pairwiseFromPlacements: fd.get("pairwiseFromPlacements") === "on",
    ratingScope: str(fd, "ratingScope") === "category" ? "category" : "game",
    kFactor: n("kFactor") ?? 32, provisionalContests: n("provisionalContests") ?? 5, minContestsForRanking: n("minContestsForRanking") ?? 3,
    labels: { score: str(fd, "scoreLabel") || undefined, placement: str(fd, "placementLabel") || undefined, time: str(fd, "timeLabel") || undefined },
    tiebreakers: ["rating", "win_pct", "contests"],
  });
}

export async function createCategory(fd: FormData) {
  const supabase = await db();
  const gameId = str(fd, "game");
  const rules = rulesFromForm(fd);
  if (!rules.success) back(`/admin/games/${gameId}`, rules.error.issues[0]?.message ?? "Invalid rules.", true);
  const name = str(fd, "name");
  if (!name) back(`/admin/games/${gameId}`, "Name is required.", true);
  const { error } = await supabase.rpc("create_category", { p_game_id: gameId, p_slug: slugify(name), p_name: name, p_rules: rules.data, p_description: str(fd, "description") || null, p_display_order: Number(str(fd, "order") || 0) });
  back(`/admin/games/${gameId}`, error ? error.message : `Category "${name}" created. Results can be entered now.`, Boolean(error));
}

/** Saves new rules as a new version. Existing results keep the version they were recorded under. */
export async function updateCategoryRules(fd: FormData) {
  const supabase = await db();
  const gameId = str(fd, "game");
  const rules = rulesFromForm(fd);
  if (!rules.success) back(`/admin/games/${gameId}`, rules.error.issues[0]?.message ?? "Invalid rules.", true);
  const { error } = await supabase.rpc("add_rule_version", { p_category_id: str(fd, "id"), p_rules: rules.data });
  if (!error) await supabase.from("categories").update({ name: str(fd, "name"), description: str(fd, "description") || null }).eq("id", str(fd, "id"));
  back(`/admin/games/${gameId}`, error ? error.message : "Rules saved as a new version.", Boolean(error));
}

export async function setCategoryArchived(fd: FormData) {
  const supabase = await db();
  const archived = str(fd, "archived") === "1";
  const { error } = await supabase.from("categories").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", str(fd, "id"));
  back(`/admin/games/${str(fd, "game")}`, error ? error.message : archived ? "Category archived." : "Category restored.", Boolean(error));
}

export async function deleteCategory(fd: FormData) {
  const supabase = await db();
  const { error } = await supabase.from("categories").delete().eq("id", str(fd, "id"));
  back(`/admin/games/${str(fd, "game")}`, error ? "This category has results. Archive it instead." : "Category removed.", Boolean(error));
}

// ---------------------------------------------------------------- seasons

export async function saveSeason(fd: FormData) {
  const supabase = await db();
  const id = str(fd, "id");
  const games = fd.getAll("games").map(String).filter(Boolean);
  const row = {
    name: str(fd, "name"),
    starts_at: new Date(`${str(fd, "start")}T00:00:00`).toISOString(),
    ends_at: new Date(new Date(`${str(fd, "end")}T00:00:00`).getTime() + 86_400_000).toISOString(),
    eligible_game_ids: games.length ? games : null,
  };
  if (!row.name || Number.isNaN(Date.parse(row.starts_at)) || Number.isNaN(Date.parse(row.ends_at))) back("/admin/seasons", "Name, start and end are required.", true);
  const { error } = id ? await supabase.from("seasons").update(row).eq("id", id) : await supabase.from("seasons").insert(row);
  back("/admin/seasons", error ? (error.message.includes("conflicting") ? "Seasons cannot overlap." : error.message) : "Season saved.", Boolean(error));
}

export async function closeSeason(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const { dataset } = await loadData();
  const champ = buildSnapshot(dataset, { seasonId: id }).standings.find((r) => r.rank === 1)?.playerId ?? null;
  const supabase = await createClient();
  const { error } = await supabase.from("seasons").update({ status: "closed", closed_at: new Date().toISOString(), champion_player_id: champ }).eq("id", id);
  if (!error) await supabase.from("activity_events").insert({ type: "season_closed", season_id: id, payload: { champion: champ } });
  back("/admin/seasons", error ? error.message : "Season closed. Lifetime statistics are unaffected.", Boolean(error));
}

export async function reopenSeason(fd: FormData) {
  const supabase = await db();
  const { error } = await supabase.from("seasons").update({ status: "open", closed_at: null, champion_player_id: null }).eq("id", str(fd, "id"));
  back("/admin/seasons", error ? error.message : "Season reopened.", Boolean(error));
}

// ---------------------------------------------------------------- rankings and settings

export async function saveChampionship(fd: FormData) {
  const supabase = await db();
  const weights: Record<string, number> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("w:")) weights[k.slice(2)] = Math.max(0, Math.min(100, Number(v) || 0));
  const eligible = fd.getAll("eligible").map(String);
  const allGames = fd.getAll("allGames").map(String);
  const cfg = {
    minContestsPerGame: Math.max(0, Number(str(fd, "minContestsPerGame")) || 0),
    minGames: Math.max(1, Number(str(fd, "minGames")) || 1),
    minCategoriesPerGame: Math.max(1, Number(str(fd, "minCategoriesPerGame")) || 1),
    weights,
    eligibleGameIds: eligible.length === allGames.length ? null : eligible,
  };
  const { error } = await supabase.from("app_settings").update({ championship: cfg }).eq("id", true);
  back("/admin/rankings", error ? error.message : "Championship settings saved. Standings recalculate immediately.", Boolean(error));
}

export async function saveSettings(fd: FormData) {
  const viewer = await requireAdmin();
  const supabase = await createClient();
  const nums = (k: string) => str(fd, k).split(",").map((x) => Number(x.trim())).filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  const tz = str(fd, "timezone");
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { back("/admin/settings", "Unknown time zone.", true); }
  const { error } = await supabase.from("app_settings").update({
    guest_access: fd.get("guest") === "on",
    verification_mode: z.enum(["none", "opponent", "admin"]).parse(str(fd, "verification")),
    timezone: tz,
    milestones: { victoryThresholds: nums("victories"), streakThresholds: nums("streaks"), ratingThresholds: nums("ratings") },
    display: { rotate: fd.get("rotate") === "on", intervalSeconds: Math.max(5, Math.min(300, Number(str(fd, "interval")) || 20)) },
    updated_by: viewer.userId,
    updated_at: new Date().toISOString(),
  }).eq("id", true);
  back("/admin/settings", error ? error.message : "Settings saved.", Boolean(error));
}

/** Rebuild the derived cache tables from results in one transaction. */
export async function recalculate() {
  await requireAdmin();
  const { dataset } = await loadData();
  const snap = buildSnapshot(dataset);
  const supabase = await createClient();
  const snapshots = [...snap.careerRatings.pools.entries()].flatMap(([pool, m]) => [...m.values()].map((r) => ({ pool, ...r })));
  const records = snap.records.records.flatMap((r) => r.history.map((h, index) => ({
    key: r.key, index, type: r.type, gameId: r.gameId, categoryId: r.categoryId ?? "", value: h.value, holders: h.holders,
    establishedAt: h.establishedAt, brokenAt: h.brokenAt, improvement: h.improvement,
  })));
  const { error } = await supabase.rpc("replace_derived_caches", {
    p_rating_events: snap.careerRatings.events, p_snapshots: snapshots, p_records: records,
    p_milestones: snap.milestones.map((m) => ({ ...m, resultId: m.resultId ?? "" })),
  });
  back("/admin/data", error ? error.message : `Recalculated ${snap.allContests.length} results: ${snap.careerRatings.events.length} rating events, ${records.length} record entries, ${snap.milestones.length} milestones.`, Boolean(error));
}

// ---------------------------------------------------------------- sign-up approvals

/** Approve a pending account: link an existing player, or create one with the given name. */
export async function approveAccount(fd: FormData) {
  const supabase = await db();
  const player = str(fd, "player");
  const { error } = await supabase.rpc("approve_account", {
    p_user_id: str(fd, "user"),
    p_player_id: player && player !== "new" ? player : null,
    p_role: z.enum(["player", "admin", "guest"]).catch("player").parse(str(fd, "role")),
    p_display_name: str(fd, "name") || null,
  });
  back("/admin/players", error ? error.message : "Account approved.", Boolean(error));
}

export async function rejectAccount(fd: FormData) {
  const supabase = await db();
  const { error } = await supabase.rpc("reject_account", { p_user_id: str(fd, "user") });
  back("/admin/players", error ? error.message : "Account declined.", Boolean(error));
}
