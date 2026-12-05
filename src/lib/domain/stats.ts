/**
 * Player and head-to-head statistics derived from normalized contests.
 *
 * Definitions (also documented in the README):
 * - Contest: one original official result a player took part in (versus formats).
 * - Two-sided contest: exactly two opposing sides in a head-to-head, outcome-only
 *   or two-team result. Win-loss-draw records and win percentage come only from these.
 * - Placement contest: a multiplayer placement result, or a team result with more
 *   than two teams. These produce first places, podiums and average placement.
 * - Pairwise outcome: one comparison between two opposing players inside a
 *   contest. A four-player race is one contest and six pairwise outcomes.
 * - Attempt: one solo performance (high score, low score, time).
 * - Win percentage = wins / (wins + losses + draws). Points percentage counts a
 *   draw as half a win. Both are null (shown as "—") when there are no decisive contests.
 */
import type { Contest, Outcome, Side } from "./types";

export function isTwoSided(c: Contest): boolean {
  return c.kind === "versus" && c.sides.length === 2 && c.format !== "multiplayer_placement";
}
export function isPlacementContest(c: Contest): boolean {
  return c.kind === "versus" && !isTwoSided(c);
}

export function sideOf(c: Contest, playerId: string): Side | undefined {
  return c.sides.find((s) => s.playerIds.includes(playerId));
}

export function compareSides(a: Side, b: Side): Outcome {
  return a.place < b.place ? "win" : a.place > b.place ? "loss" : "draw";
}

/** The outcome of a contest for a player, used for streaks and form. */
export function contestOutcome(c: Contest, playerId: string): Outcome | null {
  const side = sideOf(c, playerId);
  if (!side || c.kind !== "versus") return null;
  if (isTwoSided(c)) {
    const other = c.sides.find((s) => s !== side)!;
    return compareSides(side, other);
  }
  if (side.place !== 1) return "loss";
  return c.sides.filter((s) => s.place === 1).length > 1 ? "draw" : "win";
}

export interface PairwiseOutcome {
  resultId: string;
  playedAt: number;
  winner: string | null;
  loser: string | null;
  /** For draws winner/loser are null and both players are listed here. */
  players: [string, string];
  draw: boolean;
}

/** All pairwise outcomes between opposing players. Teammates are never compared. */
export function pairwiseOutcomes(c: Contest): PairwiseOutcome[] {
  if (c.kind !== "versus") return [];
  if (!isTwoSided(c) && !c.rules.pairwiseFromPlacements) return [];
  const out: PairwiseOutcome[] = [];
  for (let i = 0; i < c.sides.length; i++)
    for (let j = i + 1; j < c.sides.length; j++) {
      const a = c.sides[i]!, b = c.sides[j]!;
      for (const pa of a.playerIds)
        for (const pb of b.playerIds) {
          const o = compareSides(a, b);
          out.push({
            resultId: c.resultId,
            playedAt: c.playedAt,
            winner: o === "win" ? pa : o === "loss" ? pb : null,
            loser: o === "win" ? pb : o === "loss" ? pa : null,
            players: [pa, pb],
            draw: o === "draw",
          });
        }
    }
  return out;
}

export interface Streak {
  type: Outcome;
  length: number;
}

export function streaks(outcomes: Outcome[]): { current: Streak | null; longestWin: number; longestLoss: number } {
  let current: Streak | null = null;
  let longestWin = 0, longestLoss = 0;
  for (const o of outcomes) {
    if (current && current.type === o) current.length++;
    else current = { type: o, length: 1 };
    if (o === "win") longestWin = Math.max(longestWin, current.length);
    if (o === "loss") longestLoss = Math.max(longestLoss, current.length);
  }
  return { current, longestWin, longestLoss };
}

const ratio = (n: number, d: number): number | null => (d > 0 ? n / d : null);
const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export interface PlayerStats {
  playerId: string;
  contests: number;
  twoSided: number;
  wins: number;
  losses: number;
  draws: number;
  winPct: number | null;
  pointsPct: number | null;
  placementContests: number;
  firsts: number;
  podiums: number;
  avgPlacement: number | null;
  firstPct: number | null;
  podiumPct: number | null;
  pairwiseWins: number;
  pairwiseLosses: number;
  pairwiseDraws: number;
  attempts: number;
  pointsFor: number | null;
  pointsAgainst: number | null;
  avgPointsFor: number | null;
  avgPointsAgainst: number | null;
  avgMargin: number | null;
  largestVictory: { margin: number; resultId: string } | null;
  closestVictory: { margin: number; resultId: string } | null;
  currentStreak: Streak | null;
  longestWinStreak: number;
  recentForm: Outcome[];
  /** placement -> count, for placement contests. */
  placementDistribution: Record<number, number>;
}

/** Whether a contest feeds the general head-to-head (some categories keep their own). */
export const inGeneralHeadToHead = (c: Contest) => c.rules.countsInHeadToHead !== false;

/**
 * @param opts.allHeadToHead include categories that keep their own head-to-head
 *   (use when the contests are already limited to one category).
 */
export function playerStats(contests: Contest[], playerId: string, opts: { allHeadToHead?: boolean } = {}): PlayerStats {
  let wins = 0, losses = 0, draws = 0, twoSided = 0, placementContests = 0, firsts = 0, podiums = 0, attempts = 0, contestsN = 0;
  let pw = 0, pl = 0, pd = 0;
  const places: number[] = [];
  const dist: Record<number, number> = {};
  const scored: { for: number; against: number; resultId: string; outcome: Outcome }[] = [];
  const outcomes: Outcome[] = [];

  for (const c of contests) {
    const side = sideOf(c, playerId);
    if (!side) continue;
    if (c.kind === "solo") { attempts++; continue; }
    contestsN++;
    const o = contestOutcome(c, playerId);
    if (o) outcomes.push(o);
    if (isTwoSided(c)) {
      twoSided++;
      if (o === "win") wins++; else if (o === "loss") losses++; else draws++;
      const other = c.sides.find((s) => s !== side)!;
      if (side.score != null && other.score != null)
        scored.push({ for: side.score, against: other.score, resultId: c.resultId, outcome: o! });
    } else {
      placementContests++;
      places.push(side.place);
      dist[side.place] = (dist[side.place] ?? 0) + 1;
      if (side.place === 1) firsts++;
      if (side.place <= 3) podiums++;
    }
    for (const p of opts.allHeadToHead || inGeneralHeadToHead(c) ? pairwiseOutcomes(c) : []) {
      if (!p.players.includes(playerId)) continue;
      if (p.draw) pd++; else if (p.winner === playerId) pw++; else pl++;
    }
  }
  const decisive = wins + losses + draws;
  const victories = scored.filter((s) => s.outcome === "win").map((s) => ({ margin: s.for - s.against, resultId: s.resultId }));
  const byMargin = [...victories].sort((a, b) => b.margin - a.margin);
  const st = streaks(outcomes);
  const sumFor = scored.reduce((a, s) => a + s.for, 0);
  const sumAgainst = scored.reduce((a, s) => a + s.against, 0);
  return {
    playerId,
    contests: contestsN,
    twoSided,
    wins, losses, draws,
    winPct: ratio(wins, decisive),
    pointsPct: ratio(wins + draws / 2, decisive),
    placementContests,
    firsts, podiums,
    avgPlacement: mean(places),
    firstPct: ratio(firsts, placementContests),
    podiumPct: ratio(podiums, placementContests),
    pairwiseWins: pw, pairwiseLosses: pl, pairwiseDraws: pd,
    attempts,
    pointsFor: scored.length ? sumFor : null,
    pointsAgainst: scored.length ? sumAgainst : null,
    avgPointsFor: ratio(sumFor, scored.length),
    avgPointsAgainst: ratio(sumAgainst, scored.length),
    avgMargin: ratio(sumFor - sumAgainst, scored.length),
    largestVictory: byMargin[0] ?? null,
    closestVictory: byMargin.length ? byMargin[byMargin.length - 1]! : null,
    currentStreak: st.current,
    longestWinStreak: st.longestWin,
    recentForm: outcomes.slice(-5),
    placementDistribution: dist,
  };
}

export interface Meeting {
  contest: Contest;
  /** Outcome from player A's point of view. */
  outcome: Outcome;
  direct: boolean;
  scoreA: number | null;
  scoreB: number | null;
}

/** Every contest in which A and B were on opposing sides. */
export function meetings(contests: Contest[], a: string, b: string, opts: { allHeadToHead?: boolean } = {}): Meeting[] {
  const out: Meeting[] = [];
  for (const c of contests) {
    if (c.kind !== "versus") continue;
    if (!opts.allHeadToHead && !inGeneralHeadToHead(c)) continue;
    const sa = sideOf(c, a), sb = sideOf(c, b);
    if (!sa || !sb || sa === sb) continue;
    const direct = isTwoSided(c);
    if (!direct && !c.rules.pairwiseFromPlacements) continue;
    out.push({ contest: c, outcome: compareSides(sa, sb), direct, scoreA: sa.score, scoreB: sb.score });
  }
  return out;
}

export interface HeadToHead {
  a: string;
  b: string;
  meetings: number;
  directMeetings: number;
  /** Two-sided contests only. */
  direct: { wins: number; losses: number; draws: number; winPctA: number | null; winPctB: number | null };
  /** Pairwise outcomes from placement contests. */
  pairwise: { wins: number; losses: number; draws: number };
  /** All meetings combined. */
  combined: { wins: number; losses: number; draws: number };
  currentStreak: Streak | null;
  longestStreakA: number;
  longestStreakB: number;
  lastFive: Outcome[];
  lastTen: Outcome[];
  avgMarginA: number | null;
  largestVictoryA: { margin: number; resultId: string } | null;
  largestVictoryB: { margin: number; resultId: string } | null;
  byGame: Map<string, { wins: number; losses: number; draws: number }>;
  byCategory: Map<string, { wins: number; losses: number; draws: number }>;
  /** Running combined wins differential, for the rivalry progression chart. */
  progression: { playedAt: number; diff: number; resultId: string }[];
  history: Meeting[];
}

export function headToHead(contests: Contest[], a: string, b: string, opts: { allHeadToHead?: boolean } = {}): HeadToHead {
  const ms = meetings(contests, a, b, opts);
  const tally = () => ({ wins: 0, losses: 0, draws: 0 });
  const direct = tally(), pairwise = tally(), combined = tally();
  const byGame = new Map<string, ReturnType<typeof tally>>();
  const byCategory = new Map<string, ReturnType<typeof tally>>();
  const add = (t: ReturnType<typeof tally>, o: Outcome) => { if (o === "win") t.wins++; else if (o === "loss") t.losses++; else t.draws++; };
  const margins: number[] = [];
  let bigA: HeadToHead["largestVictoryA"] = null, bigB: HeadToHead["largestVictoryB"] = null;
  let diff = 0;
  const progression: HeadToHead["progression"] = [];
  for (const m of ms) {
    add(m.direct ? direct : pairwise, m.outcome);
    add(combined, m.outcome);
    for (const [map, key] of [[byGame, m.contest.gameId], [byCategory, m.contest.categoryId]] as const) {
      if (!map.has(key)) map.set(key, tally());
      add(map.get(key)!, m.outcome);
    }
    if (m.direct && m.scoreA != null && m.scoreB != null) {
      const mg = m.scoreA - m.scoreB;
      margins.push(mg);
      if (mg > 0 && (!bigA || mg > bigA.margin)) bigA = { margin: mg, resultId: m.contest.resultId };
      if (mg < 0 && (!bigB || -mg > bigB.margin)) bigB = { margin: -mg, resultId: m.contest.resultId };
    }
    diff += m.outcome === "win" ? 1 : m.outcome === "loss" ? -1 : 0;
    progression.push({ playedAt: m.contest.playedAt, diff, resultId: m.contest.resultId });
  }
  const outcomes = ms.map((m) => m.outcome);
  const sA = streaks(outcomes);
  const sB = streaks(outcomes.map((o) => (o === "win" ? "loss" : o === "loss" ? "win" : "draw")));
  const d = direct.wins + direct.losses + direct.draws;
  return {
    a, b,
    meetings: ms.length,
    directMeetings: d,
    direct: { ...direct, winPctA: ratio(direct.wins, d), winPctB: ratio(direct.losses, d) },
    pairwise, combined,
    currentStreak: sA.current,
    longestStreakA: sA.longestWin,
    longestStreakB: sB.longestWin,
    lastFive: outcomes.slice(-5),
    lastTen: outcomes.slice(-10),
    avgMarginA: mean(margins),
    largestVictoryA: bigA,
    largestVictoryB: bigB,
    byGame, byCategory, progression,
    history: ms,
  };
}

/** Matrix of combined head-to-head records: matrix[a][b] = a's record against b. */
export function headToHeadMatrix(contests: Contest[], playerIds: string[], opts: { allHeadToHead?: boolean } = {}) {
  const m: Record<string, Record<string, { wins: number; losses: number; draws: number }>> = {};
  for (const a of playerIds) {
    m[a] = {};
    for (const b of playerIds) if (a !== b) m[a]![b] = { wins: 0, losses: 0, draws: 0 };
  }
  for (const c of contests)
    for (const p of opts.allHeadToHead || inGeneralHeadToHead(c) ? pairwiseOutcomes(c) : []) {
      const [x, y] = p.players;
      if (!m[x]?.[y] || !m[y]?.[x]) continue;
      if (p.draw) { m[x]![y]!.draws++; m[y]![x]!.draws++; }
      else { m[p.winner!]![p.loser!]!.wins++; m[p.loser!]![p.winner!]!.losses++; }
    }
  return m;
}
