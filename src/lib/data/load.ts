import "server-only";
import { cache } from "react";
import { buildSnapshot, type Dataset, type Filter } from "@/lib/domain/engine";
import { createClient } from "@/lib/supabase/server";
import {
  currentCampaignLabel, mapCategory, mapGame, mapPlayer, mapResults, mapSeason, tournamentState,
  type CategoryRow, type GameRow, type MatchRow, type PlayerRow, type ResultRow, type RuleVersionRow,
  type SeasonRow, type TournamentParticipantRow, type TournamentRow,
} from "./mappers";
import { getAccess } from "./viewer";

const PAGE = 1000;

export interface ActivityEventRow { id: string; type: string; at: string; result_id: string | null; tournament_id: string | null; season_id: string | null; payload: Record<string, unknown> }

/** Supabase caps a response at 1,000 rows by default, so read results in pages. */
async function allResults(supabase: Awaited<ReturnType<typeof createClient>>): Promise<ResultRow[]> {
  const out: ResultRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("results")
      .select("id, category_id, rule_version_id, played_at, submitted_at, submitted_by, status, notes, proof_path, parent_result_id, tournament_match_id, revision, result_participants(player_id, team_index, placement, absolute_position, score, time_ms), result_teams(team_index, placement, score)")
      .order("played_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not load results: ${error.message}`);
    out.push(...(data as ResultRow[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export interface LoadedData {
  dataset: Dataset;
  raw: {
    players: PlayerRow[];
    games: GameRow[];
    categories: CategoryRow[];
    versions: RuleVersionRow[];
    results: ResultRow[];
    seasons: SeasonRow[];
    tournaments: TournamentRow[];
    matches: MatchRow[];
    tournamentParticipants: TournamentParticipantRow[];
    activityEvents: ActivityEventRow[];
  };
  tournaments: ReturnType<typeof tournamentState>[];
  avatarUrls: Map<string, string>;
}

/**
 * Loads every original result plus reference data in one pass per request.
 * At house scale (thousands of results) this is fast, and computing all
 * statistics from the source rows guarantees they are never stale.
 */
export const loadData = cache(async (): Promise<LoadedData> => {
  const supabase = await createClient();
  const viewer = await getAccess();
  const [players, games, categories, versions, seasons, tournaments, matches, tps, events, results] = await Promise.all([
    supabase.from("players").select("*").order("display_name"),
    supabase.from("games").select("*").order("display_order"),
    supabase.from("categories").select("*").order("display_order"),
    supabase.from("category_rule_versions").select("id, category_id, version, rules, effective_from"),
    supabase.from("seasons").select("*").order("starts_at"),
    supabase.from("tournaments").select("*").order("created_at", { ascending: false }),
    supabase.from("tournament_matches").select("*"),
    supabase.from("tournament_participants").select("*"),
    supabase.from("activity_events").select("id, type, at, result_id, tournament_id, season_id, payload").order("at", { ascending: false }).limit(300),
    allResults(supabase),
  ]);
  for (const r of [players, games, categories, versions, seasons, tournaments, matches, tps, events])
    if (r.error) throw new Error(`Could not load data: ${r.error.message}`);

  // New Trackmania campaigns appear automatically: if the current campaign's tracks
  // are missing, add them (idempotent, tracks only, never results) and re-read.
  const tm = (games.data as GameRow[]).find((g) => g.slug === "trackmania");
  const label = currentCampaignLabel();
  if (tm && label && !(categories.data as CategoryRow[]).some((c) => c.game_id === tm.id && c.group_label === label)) {
    const { data: added } = await supabase.rpc("ensure_trackmania_campaigns");
    if (added) {
      const [c2, v2] = await Promise.all([
        supabase.from("categories").select("*").order("display_order"),
        supabase.from("category_rule_versions").select("id, category_id, version, rules, effective_from"),
      ]);
      if (!c2.error && !v2.error) { categories.data = c2.data; versions.data = v2.data; }
    }
  }

  const playerRows = players.data as PlayerRow[];
  const avatarUrls = new Map<string, string>();
  const withAvatar = playerRows.filter((p) => p.avatar_path);
  if (withAvatar.length) {
    const { data: signed } = await supabase.storage.from("avatars").createSignedUrls(withAvatar.map((p) => p.avatar_path!), 3600);
    signed?.forEach((s, i) => { if (s.signedUrl) avatarUrls.set(withAvatar[i]!.id, s.signedUrl); });
  }

  const tRows = tournaments.data as TournamentRow[];
  const mRows = matches.data as MatchRow[];
  const rawResults = mapResults(results, categories.data as CategoryRow[], versions.data as RuleVersionRow[], tRows, mRows);
  const states = tRows.map((t) => tournamentState(t, mRows, tps.data as TournamentParticipantRow[], rawResults));
  const settings = viewer?.settings;

  const dataset: Dataset = {
    players: playerRows.map((p) => mapPlayer(p, avatarUrls.get(p.id))),
    games: (games.data as GameRow[]).map(mapGame),
    categories: (categories.data as CategoryRow[]).map(mapCategory),
    seasons: (seasons.data as SeasonRow[]).map(mapSeason),
    results: rawResults,
    championship: settings
      ? {
          minContestsPerGame: settings.championship.minContestsPerGame,
          minGames: settings.championship.minGames,
          minCategoriesPerGame: settings.championship.minCategoriesPerGame,
          weights: settings.championship.weights,
          eligibleGameIds: settings.championship.eligibleGameIds,
        }
      : undefined,
    milestoneConfig: settings?.milestones,
    tournamentWins: states
      .filter((s) => s.champion && s.tournament.status === "complete")
      .map((s) => ({ playerId: s.champion!, tournamentId: s.tournament.id, name: s.tournament.name, at: Date.parse(s.tournament.completed_at ?? s.tournament.created_at) })),
  };
  return {
    dataset,
    raw: {
      players: playerRows, games: games.data as GameRow[], categories: categories.data as CategoryRow[], versions: versions.data as RuleVersionRow[],
      results, seasons: seasons.data as SeasonRow[], tournaments: tRows, matches: mRows, tournamentParticipants: tps.data as TournamentParticipantRow[],
      activityEvents: events.data as ActivityEventRow[],
    },
    tournaments: states,
    avatarUrls,
  };
});

export const loadSnapshot = cache(async (filterKey: string) => {
  const { dataset } = await loadData();
  return buildSnapshot(dataset, JSON.parse(filterKey) as Filter);
});
