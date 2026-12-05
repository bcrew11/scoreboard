"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveSubmission } from "@/lib/domain/normalize";
import { parseStoredRules } from "@/lib/data/mappers";
import { requireAdmin, requireMember } from "@/lib/data/viewer";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const num = z.number().finite().nullable().optional();
const participantSchema = z.object({
  playerId: z.string().uuid(),
  teamIndex: z.number().int().min(0).max(15).nullable().optional(),
  placement: z.number().int().min(1).max(64).nullable().optional(),
  absolutePosition: z.number().int().min(1).max(999).nullable().optional(),
  score: num,
  timeMs: z.number().int().positive().max(359_999_999).nullable().optional(),
});
const teamSchema = z.object({ teamIndex: z.number().int().min(0).max(15), placement: z.number().int().min(1).nullable().optional(), score: num });

const submitSchema = z.object({
  categoryId: z.string().uuid(),
  playedAt: z.string().datetime({ offset: true }).nullable().optional(),
  participants: z.array(participantSchema).min(1).max(64),
  teams: z.array(teamSchema).max(16).optional(),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().uuid(),
  tournamentMatchId: z.string().uuid().nullable().optional(),
  childResultIds: z.array(z.string().uuid()).max(32).optional(),
  /** Storage path of an uploaded record photo: "<user id>/<file>". */
  proofPath: z.string().regex(/^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,100}$/).nullable().optional(),
});
export type SubmitInput = z.infer<typeof submitSchema>;

function friendly(message: string) {
  return message.replace(/^.*?ERROR:\s*/, "");
}

async function currentRules(supabase: Awaited<ReturnType<typeof createClient>>, categoryId: string) {
  const { data: cat, error } = await supabase.from("categories").select("current_version").eq("id", categoryId).single();
  if (error || !cat) throw new Error("Unknown category.");
  const { data: v } = await supabase.from("category_rule_versions").select("rules").eq("category_id", categoryId).eq("version", cat.current_version).single();
  return parseStoredRules(v?.rules);
}

/**
 * Validates on the server with the same domain logic as the form preview,
 * then writes through the transactional, idempotent database function.
 */
export async function submitResult(input: SubmitInput): Promise<ActionResult<{ id: string; status: string; duplicate: boolean }>> {
  await requireMember();
  const parsed = submitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "The submission is incomplete or malformed." };
  const v = parsed.data;
  const supabase = await createClient();
  try {
    const rules = await currentRules(supabase, v.categoryId);
    const resolved = resolveSubmission(rules, v.participants, v.teams ?? []);
    if (!resolved.ok) return { ok: false, error: resolved.errors[0]! };
    const { data, error } = await supabase.rpc("submit_result", {
      p_category_id: v.categoryId,
      p_played_at: v.playedAt ?? new Date().toISOString(),
      p_participants: resolved.value.participants,
      p_teams: rules.format === "team" ? resolved.value.teams : null,
      p_notes: v.notes ?? null,
      p_idempotency_key: v.idempotencyKey,
      p_parent_result_id: null,
      p_tournament_match_id: v.tournamentMatchId ?? null,
      p_child_result_ids: v.childResultIds?.length ? v.childResultIds : null,
      p_proof_path: v.proofPath ?? null,
    });
    if (error) return { ok: false, error: friendly(error.message) };
    revalidatePath("/", "layout");
    return { ok: true, data: data as { id: string; status: string; duplicate: boolean } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not submit the result." };
  }
}

/** Void a result. Submitters may undo their own submission for ten minutes; admins may void any result. */
export async function voidResult(resultId: string, reason: string): Promise<ActionResult> {
  await requireMember();
  if (!z.string().uuid().safeParse(resultId).success) return { ok: false, error: "Invalid result." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_result", { p_result_id: resultId, p_reason: reason.slice(0, 500) || "Voided" });
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function restoreResult(resultId: string, reason?: string): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_result", { p_result_id: resultId, p_reason: reason ?? null });
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function reviewResult(resultId: string, action: "confirm" | "dispute" | "approve" | "reject", reason?: string): Promise<ActionResult> {
  await requireMember();
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_result", { p_result_id: resultId, p_action: action, p_reason: reason ?? null });
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function requestCorrection(resultId: string, reason: string): Promise<ActionResult> {
  await requireMember();
  const r = z.string().trim().min(3).max(1000).safeParse(reason);
  if (!r.success) return { ok: false, error: "Describe what should change." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_correction", { p_result_id: resultId, p_reason: r.data });
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/admin/results");
  return { ok: true, data: undefined };
}

const editSchema = submitSchema.omit({ categoryId: true, idempotencyKey: true, tournamentMatchId: true, childResultIds: true, proofPath: true }).extend({
  resultId: z.string().uuid(),
  playedAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(3).max(500),
});

/** Administrator correction. The previous version is kept in result_revisions and all statistics rebuild. */
export async function adminUpdateResult(input: z.infer<typeof editSchema>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid edit." };
  const v = parsed.data;
  const supabase = await createClient();
  const { data: row } = await supabase.from("results").select("rule_version_id").eq("id", v.resultId).single();
  if (!row) return { ok: false, error: "Unknown result." };
  const { data: ver } = await supabase.from("category_rule_versions").select("rules").eq("id", row.rule_version_id).single();
  const rules = parseStoredRules(ver?.rules);
  const resolved = resolveSubmission(rules, v.participants, v.teams ?? []);
  if (!resolved.ok) return { ok: false, error: resolved.errors[0]! };
  const { error } = await supabase.rpc("admin_update_result", {
    p_result_id: v.resultId, p_played_at: v.playedAt, p_participants: resolved.value.participants,
    p_teams: rules.format === "team" ? resolved.value.teams : null, p_notes: v.notes ?? null, p_reason: v.reason,
  });
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function reviewCorrection(requestId: string, accept: boolean, note?: string): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_correction", { p_request_id: requestId, p_accept: accept, p_note: note ?? null });
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/admin/results");
  return { ok: true, data: undefined };
}
