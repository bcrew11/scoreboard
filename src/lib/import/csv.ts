/**
 * Historical result import. Pure parsing and validation so it can be tested
 * and previewed before anything is written.
 *
 * CSV columns (header row required, order free):
 *   result, played_at, game, category, player, placement, position, score, time, team, notes
 * Rows with the same `result` value form one result. `game`, `category` and
 * `player` are slugs. `time` accepts m:ss.mmm. `position` is the in-game position.
 */
import { resolveSubmission, type SubmissionParticipant, type SubmissionTeam } from "@/lib/domain/normalize";
import { parseTime } from "@/lib/domain/format";
import type { CategoryRules } from "@/lib/domain/rules";

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

export interface ImportCategory { id: string; gameSlug: string; slug: string; rules: CategoryRules }
export interface ImportedResult {
  key: string;
  categoryId: string;
  playedAt: string;
  participants: SubmissionParticipant[];
  teams: SubmissionTeam[];
  notes: string | null;
  errors: string[];
  label: string;
}

export function buildImport(text: string, categories: ImportCategory[], players: { id: string; slug: string }[]): { results: ImportedResult[]; errors: string[] } {
  const rows = parseCsv(text);
  if (rows.length < 2) return { results: [], errors: ["The file needs a header row and at least one data row."] };
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  for (const required of ["result", "played_at", "game", "category", "player"])
    if (col(required) < 0) return { results: [], errors: [`Missing column: ${required}`] };
  const groups = new Map<string, string[][]>();
  for (const r of rows.slice(1)) {
    const k = r[col("result")]?.trim() ?? "";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  const get = (r: string[], name: string) => (col(name) >= 0 ? (r[col(name)] ?? "").trim() : "");
  const num = (v: string) => (v === "" ? null : Number(v));
  const results: ImportedResult[] = [];
  for (const [key, list] of groups) {
    const errors: string[] = [];
    const first = list[0]!;
    const cat = categories.find((c) => c.gameSlug === get(first, "game") && c.slug === get(first, "category"));
    const playedAt = get(first, "played_at");
    if (!key) errors.push("Missing result key.");
    if (!cat) errors.push(`Unknown game/category ${get(first, "game")}/${get(first, "category")}.`);
    if (Number.isNaN(Date.parse(playedAt))) errors.push(`Invalid played_at "${playedAt}".`);
    if (list.some((r) => get(r, "game") !== get(first, "game") || get(r, "category") !== get(first, "category") || get(r, "played_at") !== playedAt))
      errors.push("All rows of a result must share game, category and played_at.");
    const participants: SubmissionParticipant[] = [];
    const teamScores = new Map<number, number | null>();
    for (const r of list) {
      const p = players.find((x) => x.slug === get(r, "player"));
      if (!p) { errors.push(`Unknown player "${get(r, "player")}".`); continue; }
      const time = get(r, "time");
      const timeMs = time ? parseTime(time) : null;
      if (time && timeMs == null) errors.push(`Invalid time "${time}".`);
      const team = num(get(r, "team"));
      if (team != null && cat?.rules.format === "team") { if (!teamScores.has(team)) teamScores.set(team, num(get(r, "score"))); }
      participants.push({
        playerId: p.id, placement: num(get(r, "placement")), absolutePosition: num(get(r, "position")),
        score: cat?.rules.format === "team" ? null : num(get(r, "score")), timeMs, teamIndex: team,
      });
    }
    const teams: SubmissionTeam[] = [...teamScores.entries()].map(([teamIndex, score]) => ({ teamIndex, score }));
    if (cat && !errors.length) {
      const res = resolveSubmission(cat.rules, participants, teams);
      if (!res.ok) errors.push(...res.errors);
    }
    results.push({
      key, categoryId: cat?.id ?? "", playedAt: Number.isNaN(Date.parse(playedAt)) ? playedAt : new Date(playedAt).toISOString(), participants, teams,
      notes: get(first, "notes") || null, errors, label: `${get(first, "game")} · ${get(first, "category")} · ${list.map((r) => get(r, "player")).join(", ")}`,
    });
  }
  return { results, errors: [] };
}

/** Deterministic idempotency key from the result content, so importing the same file twice creates nothing new. */
export async function importKey(r: ImportedResult): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify([r.categoryId, r.playedAt, [...r.participants].sort((a, b) => a.playerId.localeCompare(b.playerId)), r.teams]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  hash[6] = (hash[6]! & 0x0f) | 0x50; // version 5-style
  hash[8] = (hash[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const hex = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}
