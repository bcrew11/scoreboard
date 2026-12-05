import { parseRules, type CategoryRulesInput } from "../rules";
import type { RawParticipant, RawResult, RawTeam } from "../types";

let n = 0;
export const day = (d: number, h = 12) => new Date(Date.UTC(2026, 8, d, h)).toISOString();

export function result(
  rules: CategoryRulesInput,
  participants: (Partial<RawParticipant> & { playerId: string })[],
  opts: Partial<Omit<RawResult, "rules" | "participants">> & { teams?: RawTeam[] } = {},
): RawResult {
  n++;
  return {
    id: opts.id ?? `r${String(n).padStart(4, "0")}`,
    categoryId: opts.categoryId ?? "cat",
    gameId: opts.gameId ?? "game",
    rules: parseRules(rules),
    ruleVersion: 1,
    playedAt: opts.playedAt ?? day(1 + (n % 28)),
    submittedAt: opts.submittedAt ?? opts.playedAt ?? day(1 + (n % 28)),
    status: opts.status ?? "official",
    parentResultId: opts.parentResultId ?? null,
    tournamentMatchId: opts.tournamentMatchId ?? null,
    countsForCareer: opts.countsForCareer ?? true,
    teams: opts.teams ?? [],
    participants: participants.map((p) => ({
      teamIndex: null, placement: null, absolutePosition: null, score: null, timeMs: null, ...p,
    })),
  };
}

export const H2H: CategoryRulesInput = { format: "head_to_head", minParticipants: 2, maxParticipants: 2, allowDraws: true };
export const RACE: CategoryRulesInput = { format: "multiplayer_placement", minParticipants: 2, maxParticipants: 12 };
export const TIME: CategoryRulesInput = { format: "fastest_time", minParticipants: 1, maxParticipants: 1, decimals: 3, contributesToRatings: false };
export const BOWL: CategoryRulesInput = { format: "highest_score", minParticipants: 1, maxParticipants: 1, contributesToRatings: false };

/** Head-to-head result where `a` scored sa and `b` scored sb. */
export function h2h(a: string, sa: number, b: string, sb: number, playedAt: string, extra: Partial<RawResult> = {}) {
  const pa = sa > sb ? 1 : sa < sb ? 2 : 1;
  const pb = sb > sa ? 1 : sb < sa ? 2 : 1;
  return result(H2H, [{ playerId: a, score: sa, placement: pa }, { playerId: b, score: sb, placement: pb }], { playedAt, ...extra });
}

export function race(order: string[], playedAt: string, extra: Partial<RawResult> = {}) {
  return result(RACE, order.map((playerId, i) => ({ playerId, placement: i + 1 })), { playedAt, ...extra });
}
