/**
 * Milestones are recalculated from scratch on every read, so corrections
 * always add or remove them correctly. Names are factual.
 */
import type { RatingEvent } from "./elo";
import type { HouseRecord, PersonalBest } from "./records";
import { contestOutcome, inGeneralHeadToHead, pairwiseOutcomes } from "./stats";
import type { Contest } from "./types";

export interface Milestone {
  key: string;
  playerId: string;
  label: string;
  kind: "victories" | "streak" | "all_opponents" | "house_record" | "personal_best" | "rating" | "tournament" | "season";
  at: number;
  resultId: string | null;
  gameId: string | null;
  refId?: string | null;
}

export interface MilestoneConfig {
  victoryThresholds: number[];
  streakThresholds: number[];
  ratingThresholds: number[];
}

export const DEFAULT_MILESTONES: MilestoneConfig = {
  victoryThresholds: [1, 10, 25, 50, 100, 250, 500],
  streakThresholds: [5, 10],
  ratingThresholds: [1600, 1700, 1800, 1900, 2000],
};

export function computeMilestones(
  contests: Contest[],
  opts: {
    activePlayerIds: string[];
    ratingEvents: RatingEvent[];
    records: HouseRecord[];
    personalBests: PersonalBest[];
    poolName: (pool: string) => string;
    categoryName: (id: string) => string;
    tournamentWins?: { playerId: string; tournamentId: string; name: string; at: number }[];
    seasonWins?: { playerId: string; seasonId: string; name: string; at: number }[];
    config?: MilestoneConfig;
  },
): Milestone[] {
  const cfg = opts.config ?? DEFAULT_MILESTONES;
  const out: Milestone[] = [];
  const victories = new Map<string, number>();
  const streak = new Map<string, number>();
  const beaten = new Map<string, Set<string>>();
  const allOpponentsDone = new Set<string>();

  for (const c of contests) {
    if (c.kind !== "versus") continue;
    for (const side of c.sides)
      for (const pid of side.playerIds) {
        const o = contestOutcome(c, pid);
        if (o === "win") {
          const n = (victories.get(pid) ?? 0) + 1;
          victories.set(pid, n);
          if (cfg.victoryThresholds.includes(n))
            out.push({ key: `victories:${n}:${pid}`, playerId: pid, kind: "victories", label: n === 1 ? "First career victory" : `${n} career victories`, at: c.playedAt, resultId: c.resultId, gameId: c.gameId });
        }
        const s = o === "win" ? (streak.get(pid) ?? 0) + 1 : 0;
        streak.set(pid, s);
        if (cfg.streakThresholds.includes(s))
          out.push({ key: `streak:${s}:${pid}:${c.resultId}`, playerId: pid, kind: "streak", label: `${s} consecutive victories`, at: c.playedAt, resultId: c.resultId, gameId: c.gameId });
      }
    for (const p of inGeneralHeadToHead(c) ? pairwiseOutcomes(c) : []) {
      if (!p.winner || !p.loser) continue;
      if (!beaten.has(p.winner)) beaten.set(p.winner, new Set());
      beaten.get(p.winner)!.add(p.loser);
      const others = opts.activePlayerIds.filter((x) => x !== p.winner);
      if (others.length >= 2 && !allOpponentsDone.has(p.winner) && others.every((o) => beaten.get(p.winner!)!.has(o))) {
        allOpponentsDone.add(p.winner);
        out.push({ key: `all_opponents:${p.winner}`, playerId: p.winner, kind: "all_opponents", label: "Defeated every opponent", at: c.playedAt, resultId: c.resultId, gameId: c.gameId });
      }
    }
  }

  const firstRecord = new Set<string>();
  const recordEvents = opts.records.flatMap((r) => r.history.flatMap((h) => h.holders.map((holder) => ({ r, holder }))));
  recordEvents.sort((a, b) => a.holder.at - b.holder.at);
  for (const { r, holder } of recordEvents) {
    if (r.type !== "category_best" || firstRecord.has(holder.playerId)) continue;
    firstRecord.add(holder.playerId);
    out.push({ key: `house_record:first:${holder.playerId}`, playerId: holder.playerId, kind: "house_record", label: "First house record", at: holder.at, resultId: holder.resultId, gameId: r.gameId, refId: r.key });
  }

  for (const pb of opts.personalBests) {
    const first = pb.progression[1];
    if (first)
      out.push({ key: `pb:${pb.categoryId}:${pb.playerId}`, playerId: pb.playerId, kind: "personal_best", label: `Improved personal best in ${opts.categoryName(pb.categoryId)}`, at: first.at, resultId: first.resultId, gameId: pb.gameId });
  }

  const reached = new Set<string>();
  for (const e of opts.ratingEvents) {
    if (e.provisional) continue;
    for (const t of cfg.ratingThresholds) {
      const k = `${e.pool}:${t}:${e.playerId}`;
      if (e.after >= t && !reached.has(k)) {
        reached.add(k);
        out.push({ key: `rating:${k}`, playerId: e.playerId, kind: "rating", label: `Reached ${t} rating in ${opts.poolName(e.pool)}`, at: e.playedAt, resultId: e.resultId, gameId: e.pool.startsWith("game:") ? e.pool.slice(5) : null });
      }
    }
  }

  for (const t of opts.tournamentWins ?? [])
    out.push({ key: `tournament:${t.tournamentId}`, playerId: t.playerId, kind: "tournament", label: `Won ${t.name}`, at: t.at, resultId: null, gameId: null, refId: t.tournamentId });
  for (const s of opts.seasonWins ?? [])
    out.push({ key: `season:${s.seasonId}`, playerId: s.playerId, kind: "season", label: `Won ${s.name}`, at: s.at, resultId: null, gameId: null, refId: s.seasonId });

  return out.sort((a, b) => b.at - a.at);
}
