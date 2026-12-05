/**
 * Activity feed built from deterministic templates. No generated prose.
 */
import type { RatingEvent } from "./elo";
import { formatNumber, formatTime, ordinalWord } from "./format";
import type { Milestone } from "./milestones";
import type { HouseRecord } from "./records";
import { isTwoSided } from "./stats";
import type { Contest } from "./types";

export type ActivityType = "result" | "record" | "rank_change" | "milestone" | "tournament" | "correction";

export interface ActivityLink {
  kind: "result" | "player" | "game" | "record" | "tournament";
  id: string;
}

/** A tokenized sentence so the UI can render names as links. */
export type ActivityToken = string | { text: string; link: ActivityLink };

export interface ActivityItem {
  id: string;
  type: ActivityType;
  at: number;
  tokens: ActivityToken[];
  playerIds: string[];
  gameId: string | null;
}

export interface Names {
  player: (id: string) => string;
  game: (id: string) => string;
  category: (id: string) => string;
  pool: (pool: string) => string;
}

const p = (names: Names, id: string): ActivityToken => ({ text: names.player(id), link: { kind: "player", id } });

export function joinNames(names: Names, ids: string[]): ActivityToken[] {
  const out: ActivityToken[] = [];
  ids.forEach((id, i) => {
    if (i > 0) out.push(i === ids.length - 1 ? " and " : ", ");
    out.push(p(names, id));
  });
  return out;
}

export function resultActivity(c: Contest, names: Names): ActivityItem {
  const where: ActivityToken = { text: `${names.game(c.gameId)} · ${names.category(c.categoryId)}`, link: { kind: "result", id: c.resultId } };
  const base = { id: `result:${c.resultId}`, type: "result" as const, at: c.playedAt, gameId: c.gameId, playerIds: c.sides.flatMap((s) => s.playerIds) };
  if (c.kind === "solo") {
    const s = c.sides[0]!;
    const value = c.format === "fastest_time" ? formatTime(s.timeMs, c.rules.decimals || 3) : formatNumber(s.score, c.rules.decimals);
    return { ...base, tokens: [p(names, s.playerIds[0]!), ` recorded ${value} in `, where, "."] };
  }
  if (isTwoSided(c)) {
    const [a, b] = c.sides as [typeof c.sides[0], typeof c.sides[0]];
    const score = a.score != null && b.score != null ? `, ${formatNumber(a.score, c.rules.decimals)}–${formatNumber(b.score, c.rules.decimals)}` : "";
    if (a.place === b.place)
      return { ...base, tokens: [...joinNames(names, a.playerIds), " drew with ", ...joinNames(names, b.playerIds), score, " in ", where, "."] };
    return { ...base, tokens: [...joinNames(names, a.playerIds), " defeated ", ...joinNames(names, b.playerIds), score, " in ", where, "."] };
  }
  const winners = c.sides.filter((s) => s.place === 1).flatMap((s) => s.playerIds);
  const total = c.sides.length;
  return { ...base, tokens: [...joinNames(names, winners), ` finished first of ${total} in `, where, "."] };
}

export function recordActivity(r: HouseRecord, names: Names, valueText: (r: HouseRecord, v: number) => string): ActivityItem[] {
  const label = r.categoryId ? `${names.game(r.gameId)} · ${names.category(r.categoryId)}` : names.game(r.gameId);
  const kind: Record<HouseRecord["type"], string> = {
    category_best: "record",
    largest_margin: "largest-margin record",
    longest_win_streak: "longest winning streak record",
    most_first_places: "most first places record",
    highest_rating: "highest rating record",
  };
  return r.history.flatMap((h, i) =>
    h.holders.map((holder, j) => ({
      id: `record:${r.key}:${i}:${j}`,
      type: "record" as const,
      at: holder.at,
      gameId: r.gameId,
      playerIds: [holder.playerId],
      tokens: [
        p(names, holder.playerId),
        j > 0 ? " tied the " : i === 0 ? " set the first " : " set a new ",
        { text: `${label} ${kind[r.type]}`, link: { kind: "record", id: r.key } },
        ` of ${valueText(r, h.value)}.`,
      ],
    })),
  );
}

/** Rank movements in each rating pool, replayed from rating events. */
export function rankChangeActivity(events: RatingEvent[], names: Names): ActivityItem[] {
  const pools = new Map<string, Map<string, number>>();
  const out: ActivityItem[] = [];
  const rank = (m: Map<string, number>) => {
    const sorted = [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    return new Map(sorted.map(([id], i) => [id, i + 1]));
  };
  let i = 0;
  while (i < events.length) {
    const group: RatingEvent[] = [];
    const rid = events[i]!.resultId;
    while (i < events.length && events[i]!.resultId === rid) group.push(events[i++]!);
    const pool = group[0]!.pool;
    if (!pools.has(pool)) pools.set(pool, new Map());
    const m = pools.get(pool)!;
    const before = rank(m);
    for (const e of group) m.set(e.playerId, e.after);
    const after = rank(m);
    for (const e of group) {
      const b = before.get(e.playerId), a = after.get(e.playerId)!;
      if (b !== undefined && a < b && m.size >= 2)
        out.push({
          id: `rank:${rid}:${e.playerId}`, type: "rank_change", at: e.playedAt, gameId: pool.startsWith("game:") ? pool.slice(5) : null, playerIds: [e.playerId],
          tokens: [p(names, e.playerId), ` moved from ${ordinalWord(b)} to ${ordinalWord(a)} in the ${names.pool(pool)} ratings.`],
        });
    }
  }
  return out;
}

export function milestoneActivity(ms: Milestone[], names: Names): ActivityItem[] {
  return ms.map((m) => ({
    id: `milestone:${m.key}`, type: "milestone", at: m.at, gameId: m.gameId, playerIds: [m.playerId],
    tokens: [p(names, m.playerId), `: ${m.label.charAt(0).toLowerCase()}${m.label.slice(1)}.`],
  }));
}
