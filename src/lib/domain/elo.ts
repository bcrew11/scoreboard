/**
 * Skill ratings.
 *
 * Head-to-head: standard Elo. Expected score E = 1 / (1 + 10^((Rb - Ra) / 400)),
 * new rating = R + K * (S - E) with S = 1 / 0.5 / 0 for win / draw / loss.
 *
 * Multiplayer (and team contests with more than two teams): a simultaneous
 * pairwise adaptation. Every side is compared with every other side using
 * pre-match ratings, and the summed adjustment is divided by (n - 1):
 *
 *   delta_i = K / (n - 1) * sum_{j != i} (S_ij - E_ij)
 *
 * With n = 2 this is exactly standard Elo, so the two cases agree. Dividing by
 * (n - 1) keeps the largest possible change at K regardless of lobby size, and
 * because every comparison uses pre-match ratings the processing order of pairs
 * cannot affect the outcome.
 *
 * Teams: a team's rating is the mean of its members' pre-match ratings and each
 * member receives the team's adjustment.
 */
import type { Contest } from "./types";

export const INITIAL_RATING = 1500;

export function expectedScore(ra: number, rb: number): number {
  return 1 / (1 + Math.pow(10, (rb - ra) / 400));
}

export function eloUpdate(ra: number, rb: number, actual: 0 | 0.5 | 1, k = 32): number {
  return ra + k * (actual - expectedScore(ra, rb));
}

export interface RatingEvent {
  resultId: string;
  pool: string;
  playerId: string;
  before: number;
  after: number;
  delta: number;
  playedAt: number;
  /** Whether the rating was still provisional after this contest. */
  provisional: boolean;
}

export interface PoolRating {
  playerId: string;
  rating: number;
  /** Highest rating reached after the rating stopped being provisional. */
  peak: number | null;
  contests: number;
  provisional: boolean;
}

export interface RatingState {
  /** pool -> player -> rating */
  pools: Map<string, Map<string, PoolRating>>;
  events: RatingEvent[];
}

/** Compute side deltas for one contest from pre-match ratings. */
export function contestDeltas(sideRatings: number[], places: number[], k: number): number[] {
  const n = sideRatings.length;
  if (n < 2) return sideRatings.map(() => 0);
  return sideRatings.map((ri, i) => {
    let sum = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const s = places[i]! < places[j]! ? 1 : places[i] === places[j] ? 0.5 : 0;
      sum += s - expectedScore(ri, sideRatings[j]!);
    }
    return (k / (n - 1)) * sum;
  });
}

/**
 * Replay every rated contest in chronological order. Contests must already be
 * sorted with `compareChrono`, which makes the replay deterministic.
 */
export function computeRatings(contests: Contest[]): RatingState {
  const pools = new Map<string, Map<string, PoolRating>>();
  const events: RatingEvent[] = [];
  for (const c of contests) {
    if (!c.rated) continue;
    let pool = pools.get(c.ratingPool);
    if (!pool) pools.set(c.ratingPool, (pool = new Map()));
    const get = (id: string) => {
      let r = pool!.get(id);
      if (!r) pool!.set(id, (r = { playerId: id, rating: INITIAL_RATING, peak: null, contests: 0, provisional: true }));
      return r;
    };
    const sideRatings = c.sides.map((s) => s.playerIds.reduce((a, id) => a + get(id).rating, 0) / s.playerIds.length);
    const deltas = contestDeltas(sideRatings, c.sides.map((s) => s.place), c.rules.kFactor);
    c.sides.forEach((side, i) => {
      for (const id of side.playerIds) {
        const r = get(id);
        const before = r.rating;
        r.rating = before + deltas[i]!;
        r.contests += 1;
        r.provisional = r.contests < c.rules.provisionalContests;
        if (!r.provisional) r.peak = r.peak == null ? r.rating : Math.max(r.peak, r.rating);
        events.push({ resultId: c.resultId, pool: c.ratingPool, playerId: id, before, after: r.rating, delta: deltas[i]!, playedAt: c.playedAt, provisional: r.provisional });
      }
    });
  }
  return { pools, events };
}
