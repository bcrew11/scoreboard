"use server";
import { revalidatePath } from "next/cache";
import { loadData } from "@/lib/data/load";
import { parseStoredRules } from "@/lib/data/mappers";
import { requireAdmin } from "@/lib/data/viewer";
import { resolveSubmission } from "@/lib/domain/normalize";
import { buildImport, importKey, type ImportedResult } from "@/lib/import/csv";
import { createClient } from "@/lib/supabase/server";

async function prepare(text: string) {
  const { raw } = await loadData();
  const gameSlug = new Map(raw.games.map((g) => [g.id, g.slug]));
  const categories = raw.categories.map((c) => {
    const v = raw.versions.find((x) => x.category_id === c.id && x.version === c.current_version)!;
    return { id: c.id, gameSlug: gameSlug.get(c.game_id) ?? "", slug: c.slug, rules: parseStoredRules(v.rules) };
  });
  return { ...buildImport(text, categories, raw.players.map((p) => ({ id: p.id, slug: p.slug }))), categories };
}

export async function previewImport(text: string): Promise<{ results: Pick<ImportedResult, "key" | "label" | "playedAt" | "errors">[]; errors: string[] }> {
  await requireAdmin();
  if (text.length > 2_000_000) return { results: [], errors: ["File is too large (2 MB maximum)."] };
  const { results, errors } = await prepare(text);
  return { results: results.map(({ key, label, playedAt, errors: e }) => ({ key, label, playedAt, errors: e })), errors };
}

/** Imports valid rows only. Each result's key is derived from its content, so re-importing a file adds nothing twice. */
export async function runImport(text: string): Promise<{ created: number; duplicates: number; skipped: number; failures: string[] }> {
  await requireAdmin();
  const { results, categories } = await prepare(text);
  const supabase = await createClient();
  let created = 0, duplicates = 0, skipped = 0;
  const failures: string[] = [];
  for (const r of results) {
    if (r.errors.length) { skipped++; continue; }
    const rules = categories.find((c) => c.id === r.categoryId)!.rules;
    const resolved = resolveSubmission(rules, r.participants, r.teams);
    if (!resolved.ok) { skipped++; continue; }
    const { data, error } = await supabase.rpc("submit_result", {
      p_category_id: r.categoryId, p_played_at: r.playedAt, p_participants: resolved.value.participants,
      p_teams: rules.format === "team" ? resolved.value.teams : null, p_notes: r.notes ?? "Imported", p_idempotency_key: await importKey(r),
    });
    if (error) failures.push(`${r.key}: ${error.message}`);
    else if ((data as { duplicate: boolean }).duplicate) duplicates++;
    else created++;
  }
  revalidatePath("/", "layout");
  return { created, duplicates, skipped, failures };
}
