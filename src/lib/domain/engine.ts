/**
 * The statistics engine: one entry point that turns the stored original
 * results into every derived statistic. Nothing here reads mutable totals;
 * running it twice on the same data always gives the same answer.
 */
import { computeRatings, type RatingState } from "./elo";
import { computeMilestones, type Milestone, type MilestoneConfig } from "./milestones";
import { toContests } from "./normalize";
import { computeRecords, type RecordsResult } from "./records";
import { inSeason, type SeasonRef } from "./seasons";
import { computeStandings, DEFAULT_CHAMPIONSHIP, type ChampionshipConfig, type StandingRow } from "./standings";
import type { CategoryRef, Contest, GameRef, PlayerRef, RawResult } from "./types";

export interface Dataset {
  players: PlayerRef[];
  games: GameRef[];
  categories: CategoryRef[];
  seasons: SeasonRef[];
  results: RawResult[];
  championship?: ChampionshipConfig;
  tournamentWins?: { playerId: string; tournamentId: string; name: string; at: number }[];
  milestoneConfig?: MilestoneConfig;
}

export interface Filter {
  from?: number | null;
  to?: number | null;
  seasonId?: string | null;
  gameId?: string | null;
  categoryId?: string | null;
  playerId?: string | null;
}

export function filterContests(contests: Contest[], f: Filter, seasons: SeasonRef[] = []): Contest[] {
  const season = f.seasonId ? seasons.find((s) => s.id === f.seasonId) : null;
  return contests.filter((c) =>
    (f.from == null || c.playedAt >= f.from) &&
    (f.to == null || c.playedAt < f.to) &&
    (!season || (inSeason(c.playedAt, season) && (!season.eligibleGameIds?.length || season.eligibleGameIds.includes(c.gameId)))) &&
    (!f.gameId || c.gameId === f.gameId) &&
    (!f.categoryId || c.categoryId === f.categoryId) &&
    (!f.playerId || c.sides.some((s) => s.playerIds.includes(f.playerId!))),
  );
}

export interface Snapshot {
  allContests: Contest[];
  contests: Contest[];
  /** Continuous career ratings over all results. */
  careerRatings: RatingState;
  /** Ratings replayed only over the filtered window (period performance). */
  windowRatings: RatingState;
  records: RecordsResult;
  standings: StandingRow[];
  milestones: Milestone[];
  names: {
    player: (id: string) => string;
    game: (id: string) => string;
    category: (id: string) => string;
    pool: (pool: string) => string;
  };
}

export function buildNames(d: Pick<Dataset, "players" | "games" | "categories">) {
  const pm = new Map(d.players.map((p) => [p.id, p.displayName]));
  const gm = new Map(d.games.map((g) => [g.id, g.name]));
  const cm = new Map(d.categories.map((c) => [c.id, c]));
  const category = (id: string) => cm.get(id)?.name ?? "Unknown category";
  const game = (id: string) => gm.get(id) ?? "Unknown game";
  return {
    player: (id: string) => pm.get(id) ?? "Former player",
    game,
    category,
    pool: (pool: string) => {
      if (pool.startsWith("game:")) return game(pool.slice(5));
      const c = cm.get(pool.slice(4));
      return c ? `${game(c.gameId)} ${c.name}` : "Unknown";
    },
  };
}

export function buildSnapshot(d: Dataset, f: Filter = {}): Snapshot {
  const allContests = toContests(d.results);
  // Statistics for games or categories that are archived stay in history but
  // archived games are excluded from championship scoring in computeStandings.
  const contests = filterContests(allContests, { ...f, playerId: null }, d.seasons);
  const careerRatings = computeRatings(allContests);
  const windowed = f.from != null || f.to != null || f.seasonId != null;
  const windowRatings = windowed ? computeRatings(contests) : careerRatings;
  const records = computeRecords(contests, windowRatings.events);
  const activePlayers = d.players.filter((p) => !p.archived).map((p) => p.id);
  const standings = computeStandings(
    d.players.filter((p) => !p.archived).map((p) => p.id),
    d.games,
    d.categories,
    contests,
    windowRatings,
    records.personalBests,
    d.championship ?? DEFAULT_CHAMPIONSHIP,
  );
  const names = buildNames(d);
  const closedSeasonWins = d.seasons
    .filter((s) => s.status === "closed" && s.championPlayerId)
    .map((s) => ({ playerId: s.championPlayerId!, seasonId: s.id, name: s.name, at: Date.parse(s.endsAt) }));
  const milestones = computeMilestones(contests, {
    activePlayerIds: activePlayers,
    ratingEvents: windowRatings.events,
    records: records.records,
    personalBests: records.personalBests,
    poolName: names.pool,
    categoryName: names.category,
    tournamentWins: d.tournamentWins,
    seasonWins: closedSeasonWins,
    config: d.milestoneConfig,
  });
  return { allContests, contests, careerRatings, windowRatings, records, standings, milestones, names };
}

/** Rank changes over a period: standings now versus standings at `since`. */
export function rankMovement(d: Dataset, since: number, f: Filter = {}): Map<string, number> {
  const now = buildSnapshot(d, f).standings;
  const before = buildSnapshot(d, { ...f, to: Math.min(f.to ?? Infinity, since) }).standings;
  const prevRank = new Map(before.map((r) => [r.playerId, r.rank]));
  const out = new Map<string, number>();
  for (const r of now) {
    const p = prevRank.get(r.playerId);
    if (r.rank != null && p != null) out.set(r.playerId, p - r.rank);
  }
  return out;
}
