"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { loadData } from "@/lib/data/load";
import { requireAdmin } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { generateSkeleton, seedPlayers } from "@/lib/domain/tournaments";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "./results";

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  categoryId: z.string().uuid(),
  format: z.enum(["single_elimination", "double_elimination", "round_robin"]),
  bestOf: z.coerce.number().int().min(1).max(9).refine((n) => n % 2 === 1, "Best-of must be odd"),
  seeding: z.enum(["manual", "random", "rating"]),
  playerIds: z.array(z.string().uuid()).min(2).max(32),
  countsForCareer: z.boolean(),
  grandFinalReset: z.boolean(),
  matchRules: z.string().max(500).optional(),
  start: z.boolean(),
});

export async function createTournament(input: z.infer<typeof schema>): Promise<ActionResult<{ id: string }>> {
  await requireAdmin();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid tournament." };
  const v = parsed.data;
  const { dataset } = await loadData();
  const cat = dataset.categories.find((c) => c.id === v.categoryId);
  if (!cat) return { ok: false, error: "Unknown category." };
  const rules = dataset.results.find((r) => r.categoryId === cat.id)?.rules;
  const pool = rules?.ratingScope === "category" ? `cat:${cat.id}` : `game:${cat.gameId}`;
  const ratings = new Map([...(buildSnapshot(dataset).careerRatings.pools.get(pool)?.values() ?? [])].map((r) => [r.playerId, r.rating]));
  const randomSeed = Math.floor(Math.random() * 2 ** 31);
  const ordered = seedPlayers(v.seeding, v.playerIds, { randomSeed, ratings });
  const slots = generateSkeleton(v.format, ordered.length, v.grandFinalReset);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_tournament", {
    p_name: v.name, p_category_id: v.categoryId, p_format: v.format, p_best_of: v.bestOf, p_seeding_method: v.seeding,
    p_random_seed: randomSeed, p_grand_final_reset: v.grandFinalReset, p_counts_for_career: v.countsForCareer, p_match_rules: v.matchRules ?? null,
    p_player_ids: ordered, p_slots: slots, p_start: v.start,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/tournaments");
  return { ok: true, data: { id: data as string } };
}

export async function setTournamentStatus(id: string, status: "active" | "complete" | "cancelled", champion?: string | null): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_tournament_status", { p_tournament_id: id, p_status: status, p_champion: champion ?? null });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
