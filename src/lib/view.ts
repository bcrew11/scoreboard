/** View helpers shared by server pages: filter parsing and display formatting. */
import type { Filter } from "@/lib/domain/engine";
import { formatNumber, formatTime, formatValue } from "@/lib/domain/format";
import type { HouseRecord } from "@/lib/domain/records";
import { currentSeason, type SeasonRef } from "@/lib/domain/seasons";
import type { CategoryRef, GameRef, PlayerRef } from "@/lib/domain/types";
import type { Dataset } from "@/lib/domain/engine";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? undefined;

export interface ParsedFilter {
  filter: Filter;
  /** Human label of the time window, e.g. "All time", "Fall 2026", "Last 7 days". */
  label: string;
  allTime: boolean;
  range: string;
  game: GameRef | null;
  category: CategoryRef | null;
  player: PlayerRef | null;
  season: SeasonRef | null;
  key: string;
}

const DAY = 86_400_000;

export function parseFilter(sp: Record<string, string | string[] | undefined>, d: Dataset, now = Date.now()): ParsedFilter {
  const range = one(sp.range) ?? "all";
  const game = d.games.find((g) => g.slug === one(sp.game)) ?? null;
  const category = d.categories.find((c) => c.id === one(sp.category) && (!game || c.gameId === game.id)) ?? null;
  const player = d.players.find((p) => p.slug === one(sp.player)) ?? null;
  const f: Filter = { gameId: game?.id ?? null, categoryId: category?.id ?? null, playerId: player?.id ?? null };
  let label = "All time";
  let season: SeasonRef | null = null;
  if (range === "season") {
    season = d.seasons.find((s) => s.id === one(sp.season)) ?? currentSeason(d.seasons, now);
    if (season) { f.seasonId = season.id; label = season.name; } else label = "All time (no season configured)";
  } else if (range === "7d") { f.from = now - 7 * DAY; label = "Last 7 days"; }
  else if (range === "30d") { f.from = now - 30 * DAY; label = "Last 30 days"; }
  else if (range === "custom") {
    const from = one(sp.from), to = one(sp.to);
    if (from) f.from = Date.parse(from);
    if (to) f.to = Date.parse(to) + DAY;
    label = `${from ?? "…"} – ${to ?? "today"}`;
  }
  const allTime = f.from == null && f.to == null && !f.seasonId;
  return { filter: f, label, allTime, range, game, category, player, season, key: JSON.stringify({ ...f, playerId: null }) };
}

export function recordTitle(r: HouseRecord, names: { game: (id: string) => string; category: (id: string) => string; pool: (p: string) => string }): string {
  switch (r.type) {
    case "category_best": return r.better === "lower" ? (r.valueKind === "time" ? "Fastest time" : "Lowest score") : "Highest score";
    case "largest_margin": return "Largest victory margin";
    case "longest_win_streak": return "Longest winning streak";
    case "most_first_places": return "Most first places";
    case "highest_rating": return "Highest rating";
  }
}

export function recordScope(r: HouseRecord, names: { game: (id: string) => string; category: (id: string) => string; pool: (p: string) => string }): string {
  if (r.type === "highest_rating" && r.pool) return names.pool(r.pool);
  return r.categoryId ? `${names.game(r.gameId)} · ${names.category(r.categoryId)}` : names.game(r.gameId);
}

export function recordValue(r: HouseRecord, value: number, d: Dataset): string {
  if (r.valueKind === "time") return formatTime(value);
  if (r.valueKind === "count") return r.type === "longest_win_streak" ? `${value} straight` : formatNumber(value);
  const rules = d.results.find((x) => x.categoryId === r.categoryId)?.rules;
  return formatValue(value, r.valueKind, rules?.decimals ?? 0, r.valueKind === "score" ? rules?.unit ?? "" : "");
}

export function playerById(d: Dataset) {
  const m = new Map(d.players.map((p) => [p.id, p]));
  return (id: string) => m.get(id);
}

export const poolGameId = (pool: string, d: Dataset) =>
  pool.startsWith("game:") ? pool.slice(5) : d.categories.find((c) => c.id === pool.slice(4))?.gameId ?? null;
