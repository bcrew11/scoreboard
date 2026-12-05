/**
 * Maps database rows to domain objects. Pure functions so they can be tested
 * against real query output without a running Next.js server.
 */
import { categoryRulesSchema, type CategoryRules } from "@/lib/domain/rules";
import type { SeasonRef } from "@/lib/domain/seasons";
import {
  BYE, champion, eliminationPlacements, resolveBracket, roundRobinComplete, roundRobinStandings,
  topoSort, type MatchSlot, type ResolvedMatch, type SeriesWins, type TournamentFormat,
} from "@/lib/domain/tournaments";
import type { CategoryRef, GameRef, PlayerRef, RawResult, ResultStatus } from "@/lib/domain/types";

export interface PlayerRow { id: string; display_name: string; slug: string; avatar_path: string | null; joined_at: string; archived_at: string | null }
export interface GameRow { id: string; slug: string; name: string; description: string | null; icon: string | null; display_order: number; include_in_overall: boolean; weight: number | string; archived_at: string | null }
export interface CategoryRow { id: string; game_id: string; slug: string; name: string; description: string | null; display_order: number; current_version: number; archived_at: string | null; group_label?: string | null; group_order?: number }
export interface RuleVersionRow { id: string; category_id: string; version: number; rules: unknown; effective_from: string }
export interface ParticipantRow { player_id: string; team_index: number | null; placement: number | null; absolute_position: number | null; score: number | string | null; time_ms: number | string | null }
export interface TeamRow { team_index: number; placement: number | null; score: number | string | null }
export interface ResultRow {
  id: string; category_id: string; rule_version_id: string; played_at: string; submitted_at: string; submitted_by: string | null;
  status: ResultStatus; notes: string | null; proof_path?: string | null; parent_result_id: string | null; tournament_match_id: string | null; revision: number;
  result_participants: ParticipantRow[]; result_teams: TeamRow[];
}
export interface SeasonRow { id: string; name: string; starts_at: string; ends_at: string; status: "open" | "closed"; eligible_game_ids: string[] | null; champion_player_id: string | null }
export interface TournamentRow {
  id: string; name: string; category_id: string; format: TournamentFormat; best_of: number; seeding_method: string; status: string;
  counts_for_career: boolean; grand_final_reset: boolean; champion_player_id: string | null; started_at: string | null; completed_at: string | null; match_rules: string | null; created_at: string;
}
export interface MatchRow { id: string; tournament_id: string; slot_key: string; bracket: MatchSlot["bracket"]; round: number; idx: number; source_a: MatchSlot["a"]; source_b: MatchSlot["b"]; reset_of: string | null }
export interface TournamentParticipantRow { tournament_id: string; player_id: string; seed: number }

const num = (v: number | string | null): number | null => (v == null ? null : Number(v));

export const mapPlayer = (r: PlayerRow, avatarUrl?: string | null): PlayerRef => ({
  id: r.id, displayName: r.display_name, slug: r.slug, avatarUrl: avatarUrl ?? null, joinedAt: r.joined_at, archived: r.archived_at != null,
});

export const mapGame = (r: GameRow): GameRef => ({
  id: r.id, slug: r.slug, name: r.name, displayOrder: r.display_order, archived: r.archived_at != null,
  includeInOverall: r.include_in_overall, weight: Number(r.weight),
});

export const mapCategory = (r: CategoryRow): CategoryRef => ({
  id: r.id, gameId: r.game_id, slug: r.slug, name: r.name, displayOrder: r.display_order, archived: r.archived_at != null,
  groupLabel: r.group_label ?? null, groupOrder: r.group_order ?? 0,
});

/** The Trackmania campaign running at a given time (mirrors ensure_trackmania_campaigns in SQL). */
export function currentCampaignLabel(now = new Date()): string | null {
  const y = now.getUTCFullYear();
  if (y < 2026 || (y === 2026 && now < new Date(Date.UTC(2026, 0, 27)))) return null;
  const q = y === 2026 && now < new Date(Date.UTC(2026, 3, 1)) ? 0 : Math.floor(now.getUTCMonth() / 3);
  return `${["Winter", "Spring", "Summer", "Fall"][q]} ${y}`;
}

export const mapSeason = (r: SeasonRow): SeasonRef => ({
  id: r.id, name: r.name, startsAt: r.starts_at, endsAt: r.ends_at, status: r.status, eligibleGameIds: r.eligible_game_ids, championPlayerId: r.champion_player_id,
});

/** Parse stored rules, filling defaults. Invalid stored rules fall back to the raw object's format so history still renders. */
export function parseStoredRules(raw: unknown): CategoryRules {
  const parsed = categoryRulesSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  throw new Error(`Stored category rules are invalid: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
}

export function mapResults(
  rows: ResultRow[],
  categories: CategoryRow[],
  versions: RuleVersionRow[],
  tournaments: TournamentRow[],
  matches: Pick<MatchRow, "id" | "tournament_id">[],
): RawResult[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const versionById = new Map(versions.map((v) => [v.id, { version: v.version, rules: parseStoredRules(v.rules) }]));
  const tournamentOfMatch = new Map(matches.map((m) => [m.id, m.tournament_id]));
  const tById = new Map(tournaments.map((t) => [t.id, t]));
  return rows.map((r) => {
    const v = versionById.get(r.rule_version_id);
    const cat = catById.get(r.category_id);
    if (!v || !cat) throw new Error(`Result ${r.id} references a missing category or rule version`);
    const t = r.tournament_match_id ? tById.get(tournamentOfMatch.get(r.tournament_match_id) ?? "") : undefined;
    return {
      id: r.id,
      categoryId: r.category_id,
      gameId: cat.game_id,
      rules: v.rules,
      ruleVersion: v.version,
      playedAt: r.played_at,
      submittedAt: r.submitted_at,
      status: r.status,
      parentResultId: r.parent_result_id,
      tournamentMatchId: r.tournament_match_id,
      countsForCareer: t ? t.counts_for_career : true,
      notes: r.notes,
      proofPath: r.proof_path ?? null,
      participants: r.result_participants.map((p) => ({
        playerId: p.player_id, teamIndex: p.team_index, placement: p.placement, absolutePosition: p.absolute_position,
        score: num(p.score), timeMs: num(p.time_ms),
      })),
      teams: r.result_teams.map((t) => ({ teamIndex: t.team_index, placement: t.placement, score: num(t.score) })),
    };
  });
}

export interface TournamentState {
  tournament: TournamentRow;
  slots: MatchSlot[];
  matchIdBySlot: Map<string, string>;
  seeds: Map<number, string>;
  resolved: Map<string, ResolvedMatch>;
  champion: string | null;
  placements: { playerId: string; place: number | null }[];
  roundRobin: ReturnType<typeof roundRobinStandings> | null;
}

/** Resolve a tournament bracket from its skeleton and the official results linked to it. */
export function tournamentState(
  t: TournamentRow,
  matchRows: MatchRow[],
  participants: TournamentParticipantRow[],
  results: RawResult[],
): TournamentState {
  const rows = matchRows.filter((m) => m.tournament_id === t.id);
  rows.sort((a, b) => a.round - b.round || a.idx - b.idx);
  const slots = topoSort(rows.map((m): MatchSlot => ({ key: m.slot_key, bracket: m.bracket, round: m.round, index: m.idx, a: m.source_a, b: m.source_b, ...(m.reset_of ? { resetOf: m.reset_of } : {}) })));
  const slotByMatchId = new Map(rows.map((m) => [m.id, m.slot_key]));
  const seeds = new Map(participants.filter((p) => p.tournament_id === t.id).map((p) => [p.seed, p.player_id]));
  const series: SeriesWins = new Map();
  for (const r of results) {
    if (r.status !== "official" || !r.tournamentMatchId) continue;
    const key = slotByMatchId.get(r.tournamentMatchId);
    if (!key) continue;
    const winners = r.rules.format === "team" ? [] : r.participants.filter((p) => p.placement === 1);
    const game = { resultId: r.id, players: r.participants.map((p) => p.playerId), winner: winners.length === 1 ? winners[0]!.playerId : null };
    if (!series.has(key)) series.set(key, []);
    series.get(key)!.push(game);
  }
  const resolved = resolveBracket(slots, seeds, series, t.best_of);
  const rr = t.format === "round_robin" ? roundRobinStandings(resolved, seeds) : null;
  const champ = t.format === "round_robin" ? (roundRobinComplete(resolved) ? rr![0]?.playerId ?? null : null) : champion(t.format, resolved);
  const placements = t.format === "round_robin"
    ? rr!.map((r) => ({ playerId: r.playerId, place: roundRobinComplete(resolved) ? r.rank : null }))
    : eliminationPlacements(t.format, resolved, seeds);
  return { tournament: t, slots, matchIdBySlot: new Map(rows.map((m) => [m.slot_key, m.id])), seeds, resolved, champion: champ && champ !== BYE ? champ : null, placements, roundRobin: rr };
}
