/**
 * House records and personal bests, rebuilt chronologically from contests.
 *
 * Every record is reconstructed by replaying observations in played-at order,
 * so retroactive entries, edits and voids always produce a correct history.
 * A record is broken only by a strictly better value; an equal value makes the
 * new player a co-holder (a tied record).
 */
import type { RatingEvent } from "./elo";
import { betterDirection } from "./rules";
import { contestOutcome, isPlacementContest, isTwoSided } from "./stats";
import type { Contest } from "./types";

export type RecordType =
  | "category_best"
  | "largest_margin"
  | "longest_win_streak"
  | "most_first_places"
  | "highest_rating";

export interface RecordHolder {
  playerId: string;
  resultId: string | null;
  at: number;
}

export interface RecordEntry {
  value: number;
  holders: RecordHolder[];
  establishedAt: number;
  brokenAt: number | null;
  /** Improvement over the previous record (absolute), null for the first entry. */
  improvement: number | null;
}

export interface HouseRecord {
  key: string;
  type: RecordType;
  gameId: string;
  categoryId: string | null;
  pool: string | null;
  better: "higher" | "lower";
  /** "time" values are milliseconds. */
  valueKind: "time" | "score" | "count" | "rating" | "margin";
  current: RecordEntry;
  /** Oldest first; the last entry equals `current`. */
  history: RecordEntry[];
}

interface Observation {
  key: string;
  type: RecordType;
  gameId: string;
  categoryId: string | null;
  pool: string | null;
  better: "higher" | "lower";
  valueKind: HouseRecord["valueKind"];
  value: number;
  playerId: string;
  resultId: string | null;
  at: number;
  /** Cumulative counters: a sole holder extending their own record updates in place. */
  coalesce: boolean;
}

class Tracker {
  records = new Map<string, HouseRecord>();
  observe(o: Observation) {
    const r = this.records.get(o.key);
    const holder: RecordHolder = { playerId: o.playerId, resultId: o.resultId, at: o.at };
    if (!r) {
      const entry: RecordEntry = { value: o.value, holders: [holder], establishedAt: o.at, brokenAt: null, improvement: null };
      this.records.set(o.key, {
        key: o.key, type: o.type, gameId: o.gameId, categoryId: o.categoryId, pool: o.pool,
        better: o.better, valueKind: o.valueKind, current: entry, history: [entry],
      });
      return;
    }
    const cur = r.current;
    const isBetter = o.better === "higher" ? o.value > cur.value : o.value < cur.value;
    if (isBetter) {
      const soleSelf = cur.holders.length === 1 && cur.holders[0]!.playerId === o.playerId;
      if (o.coalesce && soleSelf) {
        cur.value = o.value;
        cur.holders = [holder];
        return;
      }
      cur.brokenAt = o.at;
      const entry: RecordEntry = { value: o.value, holders: [holder], establishedAt: o.at, brokenAt: null, improvement: Math.abs(o.value - cur.value) };
      r.history.push(entry);
      r.current = entry;
    } else if (o.value === cur.value && !cur.holders.some((h) => h.playerId === o.playerId)) {
      cur.holders.push(holder);
    }
  }
}

export interface PersonalBest {
  playerId: string;
  categoryId: string;
  gameId: string;
  better: "higher" | "lower";
  valueKind: "time" | "score";
  best: number;
  resultId: string;
  at: number;
  attempts: number;
  /** Each improvement, oldest first. */
  progression: { value: number; at: number; resultId: string }[];
}

export interface RecordsResult {
  records: HouseRecord[];
  personalBests: PersonalBest[];
}

export function computeRecords(contests: Contest[], ratingEvents: RatingEvent[] = []): RecordsResult {
  const t = new Tracker();
  const pbs = new Map<string, PersonalBest>();
  const streak = new Map<string, number>(); // game|player -> current win streak
  const firsts = new Map<string, number>(); // category|player -> first places

  type Obs = Observation;
  const queue: Obs[] = [];

  for (const c of contests) {
    if (!c.rules.contributesToRecords) continue;
    if (c.kind === "solo") {
      const s = c.sides[0]!;
      const value = c.format === "fastest_time" ? s.timeMs : s.score;
      if (value == null) continue;
      const better = betterDirection(c.format);
      const valueKind = c.format === "fastest_time" ? "time" : "score";
      const pid = s.playerIds[0]!;
      const pk = `${pid}|${c.categoryId}`;
      let pb = pbs.get(pk);
      if (!pb) {
        pb = { playerId: pid, categoryId: c.categoryId, gameId: c.gameId, better, valueKind, best: value, resultId: c.resultId, at: c.playedAt, attempts: 0, progression: [{ value, at: c.playedAt, resultId: c.resultId }] };
        pbs.set(pk, pb);
      } else if (better === "higher" ? value > pb.best : value < pb.best) {
        pb.best = value; pb.resultId = c.resultId; pb.at = c.playedAt;
        pb.progression.push({ value, at: c.playedAt, resultId: c.resultId });
      }
      pb.attempts++;
      if (c.rules.establishesRecords)
        queue.push({ key: `best:${c.categoryId}`, type: "category_best", gameId: c.gameId, categoryId: c.categoryId, pool: null, better, valueKind, value, playerId: pid, resultId: c.resultId, at: c.playedAt, coalesce: false });
      continue;
    }
    if (!c.rules.establishesRecords) continue;
    if (isTwoSided(c)) {
      const [w, l] = c.sides as [typeof c.sides[0], typeof c.sides[0]];
      if (w.place < l.place && w.score != null && l.score != null) {
        for (const pid of w.playerIds)
          queue.push({ key: `margin:${c.categoryId}`, type: "largest_margin", gameId: c.gameId, categoryId: c.categoryId, pool: null, better: "higher", valueKind: "margin", value: w.score - l.score, playerId: pid, resultId: c.resultId, at: c.playedAt, coalesce: false });
      }
    }
    if (isPlacementContest(c) && c.format === "multiplayer_placement") {
      const winners = c.sides.filter((s) => s.place === 1);
      if (winners.length === 1)
        for (const pid of winners[0]!.playerIds) {
          const k = `${c.categoryId}|${pid}`;
          const n = (firsts.get(k) ?? 0) + 1;
          firsts.set(k, n);
          queue.push({ key: `firsts:${c.categoryId}`, type: "most_first_places", gameId: c.gameId, categoryId: c.categoryId, pool: null, better: "higher", valueKind: "count", value: n, playerId: pid, resultId: c.resultId, at: c.playedAt, coalesce: true });
        }
    }
    for (const side of c.sides)
      for (const pid of side.playerIds) {
        const o = contestOutcome(c, pid);
        const k = `${c.gameId}|${pid}`;
        const n = o === "win" ? (streak.get(k) ?? 0) + 1 : 0;
        streak.set(k, n);
        if (n > 0)
          queue.push({ key: `streak:${c.gameId}`, type: "longest_win_streak", gameId: c.gameId, categoryId: null, pool: null, better: "higher", valueKind: "count", value: n, playerId: pid, resultId: c.resultId, at: c.playedAt, coalesce: true });
      }
  }

  for (const e of ratingEvents) {
    if (e.provisional) continue;
    const gameId = e.pool.startsWith("game:") ? e.pool.slice(5) : "";
    queue.push({ key: `rating:${e.pool}`, type: "highest_rating", gameId, categoryId: e.pool.startsWith("cat:") ? e.pool.slice(4) : null, pool: e.pool, better: "higher", valueKind: "rating", value: Math.round(e.after), playerId: e.playerId, resultId: e.resultId, at: e.playedAt, coalesce: true });
  }

  // Stable: contests already chronological; rating events merged by time.
  queue.sort((a, b) => a.at - b.at);
  for (const o of queue) t.observe(o);

  return { records: [...t.records.values()], personalBests: [...pbs.values()] };
}

/** Leaderboard of each player's best in a solo category. */
export function soloLeaderboard(pbs: PersonalBest[], categoryId: string) {
  const rows = pbs.filter((p) => p.categoryId === categoryId);
  if (!rows.length) return [];
  const better = rows[0]!.better;
  rows.sort((a, b) => (better === "higher" ? b.best - a.best : a.best - b.best) || a.at - b.at);
  const leader = rows[0]!.best;
  let lastRank = 0;
  return rows.map((p, i) => {
    const rank = i > 0 && rows[i - 1]!.best === p.best ? lastRank : i + 1;
    lastRank = rank;
    return { ...p, rank, gapToRecord: Math.abs(p.best - leader) };
  });
}

