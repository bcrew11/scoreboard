/**
 * Overall championship standings: a transparent normalized performance index.
 *
 * 1. Each game is made of components:
 *    - every rating pool belonging to the game (competitive play), and
 *    - every solo category (high score, low score, fastest time).
 * 2. Component score (0–100):
 *    - Rating pool: the player's average Elo expected score against every other
 *      eligible player in the pool, times 100. 50 means level with the field.
 *    - Solo category: 100 × (n − rank) / (n − 1) among players with an entry.
 *    A component needs at least two eligible players; otherwise nobody is compared.
 * 3. Game score = mean of the player's component scores in that game.
 * 4. Championship score = weighted mean of game scores (default equal weights)
 *    across the games where the player is eligible.
 * 5. A player is ranked only after meeting the minimum game count; others are
 *    listed as not yet eligible, never scored as zero.
 */
import { expectedScore, type RatingState } from "./elo";
import { soloLeaderboard, type PersonalBest } from "./records";
import type { CategoryRef, Contest, GameRef } from "./types";

export interface ChampionshipConfig {
  /** Game id -> weight. Missing games use the game's configured weight. */
  weights?: Record<string, number>;
  /** If set, only these games count. */
  eligibleGameIds?: string[] | null;
  /** Minimum contests/attempts in a game for it to count for a player. */
  minContestsPerGame: number;
  /** Minimum number of eligible games for a player to be ranked. */
  minGames: number;
  /** Minimum solo categories with an entry for a solo-only game to count. */
  minCategoriesPerGame: number;
}

export const DEFAULT_CHAMPIONSHIP: ChampionshipConfig = {
  minContestsPerGame: 3,
  minGames: 2,
  minCategoriesPerGame: 1,
};

export interface GameContribution {
  gameId: string;
  score: number;
  weight: number;
  contests: number;
  components: { key: string; label: "rating" | "leaderboard"; score: number }[];
}

export interface StandingRow {
  playerId: string;
  rank: number | null;
  score: number | null;
  eligible: boolean;
  reason: string | null;
  gamesCounted: number;
  totalContests: number;
  contributions: GameContribution[];
}

export function computeStandings(
  playerIds: string[],
  games: GameRef[],
  categories: CategoryRef[],
  contests: Contest[],
  ratings: RatingState,
  personalBests: PersonalBest[],
  config: ChampionshipConfig = DEFAULT_CHAMPIONSHIP,
): StandingRow[] {
  const countable = games.filter(
    (g) => g.includeInOverall && !g.archived && (!config.eligibleGameIds || config.eligibleGameIds.includes(g.id)),
  );
  const activity = new Map<string, number>(); // game|player -> contests + attempts
  for (const c of contests)
    for (const s of c.sides)
      for (const p of s.playerIds) activity.set(`${c.gameId}|${p}`, (activity.get(`${c.gameId}|${p}`) ?? 0) + 1);

  const perPlayer = new Map<string, GameContribution[]>(playerIds.map((p) => [p, []]));

  for (const g of countable) {
    const weight = config.weights?.[g.id] ?? g.weight;
    if (!(weight > 0)) continue;
    const comps = new Map<string, { key: string; label: "rating" | "leaderboard"; score: number }[]>();
    const push = (pid: string, comp: { key: string; label: "rating" | "leaderboard"; score: number }) => {
      if (!comps.has(pid)) comps.set(pid, []);
      comps.get(pid)!.push(comp);
    };
    const catIds = new Set(categories.filter((c) => c.gameId === g.id).map((c) => c.id));
    for (const [pool, map] of ratings.pools) {
      const belongs = pool === `game:${g.id}` || (pool.startsWith("cat:") && catIds.has(pool.slice(4)));
      if (!belongs) continue;
      const eligible = [...map.values()].filter((r) => r.contests >= config.minContestsPerGame && perPlayer.has(r.playerId));
      if (eligible.length < 2) continue;
      for (const r of eligible) {
        const others = eligible.filter((o) => o !== r);
        const avg = others.reduce((a, o) => a + expectedScore(r.rating, o.rating), 0) / others.length;
        push(r.playerId, { key: pool, label: "rating", score: avg * 100 });
      }
    }
    const soloCats = new Set(personalBests.filter((p) => p.gameId === g.id).map((p) => p.categoryId));
    const soloCounts = new Map<string, number>();
    for (const cid of soloCats) {
      const board = soloLeaderboard(personalBests, cid).filter((r) => perPlayer.has(r.playerId));
      if (board.length < 2) continue;
      const n = board.length;
      for (const row of board) {
        push(row.playerId, { key: `cat:${cid}`, label: "leaderboard", score: (100 * (n - row.rank)) / (n - 1) });
        soloCounts.set(row.playerId, (soloCounts.get(row.playerId) ?? 0) + 1);
      }
    }
    for (const [pid, list] of comps) {
      const n = activity.get(`${g.id}|${pid}`) ?? 0;
      if (n < config.minContestsPerGame) continue;
      const hasRating = list.some((c) => c.label === "rating");
      if (!hasRating && (soloCounts.get(pid) ?? 0) < config.minCategoriesPerGame) continue;
      const score = list.reduce((a, c) => a + c.score, 0) / list.length;
      perPlayer.get(pid)!.push({ gameId: g.id, score, weight, contests: n, components: list });
    }
  }

  const rows: StandingRow[] = playerIds.map((pid) => {
    const contribs = perPlayer.get(pid)!;
    const totalContests = [...activity.entries()].filter(([k]) => k.endsWith(`|${pid}`)).reduce((a, [, v]) => a + v, 0);
    const wsum = contribs.reduce((a, c) => a + c.weight, 0);
    const score = wsum > 0 ? contribs.reduce((a, c) => a + c.score * c.weight, 0) / wsum : null;
    const eligible = contribs.length >= config.minGames;
    const reason = eligible
      ? null
      : totalContests === 0
        ? "No results"
        : `Needs ${config.minGames} eligible game${config.minGames === 1 ? "" : "s"} (has ${contribs.length})`;
    return { playerId: pid, rank: null, score, eligible, reason, gamesCounted: contribs.length, totalContests, contributions: contribs };
  });

  const ranked = rows
    .filter((r) => r.eligible)
    .sort((a, b) => b.score! - a.score! || b.gamesCounted - a.gamesCounted || b.totalContests - a.totalContests || (a.playerId < b.playerId ? -1 : 1));
  ranked.forEach((r, i) => {
    const prev = ranked[i - 1];
    r.rank = prev && Math.abs(prev.score! - r.score!) < 1e-9 && prev.gamesCounted === r.gamesCounted && prev.totalContests === r.totalContests ? prev.rank : i + 1;
  });
  const unranked = rows.filter((r) => !r.eligible).sort((a, b) => b.gamesCounted - a.gamesCounted || b.totalContests - a.totalContests);
  return [...ranked, ...unranked];
}

/** Per-pool leaderboard of ratings. */
export function ratingLeaderboard(ratings: RatingState, pool: string, minContests = 0) {
  const map = ratings.pools.get(pool);
  if (!map) return [];
  return [...map.values()]
    .filter((r) => r.contests >= minContests)
    .sort((a, b) => Number(a.provisional) - Number(b.provisional) || b.rating - a.rating);
}
