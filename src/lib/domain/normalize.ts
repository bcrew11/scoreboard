/**
 * Turns raw submitted participants into resolved placements, validates them
 * against category rules, and converts stored results into normalized contests.
 *
 * This module is shared by the entry form (live preview), the server action
 * (authoritative validation before the database write) and the statistics
 * engine, so all three agree on who won.
 */
import { isSoloFormat, type CategoryRules } from "./rules";
import type { Contest, RawParticipant, RawResult, RawTeam, Side } from "./types";

export interface SubmissionParticipant {
  playerId: string;
  teamIndex?: number | null;
  placement?: number | null;
  absolutePosition?: number | null;
  score?: number | null;
  timeMs?: number | null;
}

export interface SubmissionTeam {
  teamIndex: number;
  placement?: number | null;
  score?: number | null;
}

export interface ResolvedSubmission {
  participants: RawParticipant[];
  teams: RawTeam[];
}

export type ResolveResult =
  | { ok: true; value: ResolvedSubmission }
  | { ok: false; errors: string[] };

/** Standard competition ranking ("1224"): equal values share a place. */
export function rankValues<T>(items: T[], value: (t: T) => number, better: "higher" | "lower"): Map<T, number> {
  const sorted = [...items].sort((a, b) => (better === "higher" ? value(b) - value(a) : value(a) - value(b)));
  const out = new Map<T, number>();
  sorted.forEach((item, i) => {
    const prev = sorted[i - 1];
    if (i > 0 && prev !== undefined && value(prev) === value(item)) out.set(item, out.get(prev)!);
    else out.set(item, i + 1);
  });
  return out;
}

/** Re-normalize arbitrary placements (e.g. 1,1,4) to competition ranking among those present. */
function normalizePlaces(places: number[]): number[] {
  const idx = places.map((p, i) => ({ p, i }));
  const ranks = rankValues(idx, (x) => x.p, "lower");
  return idx.map((x) => ranks.get(x)!);
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function checkScore(rules: CategoryRules, score: number, label: string, errors: string[]) {
  if (rules.scoreMin != null && score < rules.scoreMin) errors.push(`${label} must be at least ${rules.scoreMin}.`);
  if (rules.scoreMax != null && score > rules.scoreMax) errors.push(`${label} must be at most ${rules.scoreMax}.`);
  const factor = 10 ** rules.decimals;
  if (Math.abs(Math.round(score * factor) - score * factor) > 1e-6)
    errors.push(`${label} allows ${rules.decimals === 0 ? "whole numbers only" : `up to ${rules.decimals} decimal places`}.`);
}

/**
 * Validate a submission against the category rules and resolve every
 * participant's relative placement.
 */
export function resolveSubmission(
  rules: CategoryRules,
  participants: SubmissionParticipant[],
  teams: SubmissionTeam[] = [],
): ResolveResult {
  const errors: string[] = [];
  const ids = participants.map((p) => p.playerId);
  if (new Set(ids).size !== ids.length) errors.push("A player can only appear once in a result.");
  if (participants.length < rules.minParticipants)
    errors.push(`At least ${rules.minParticipants} player${rules.minParticipants === 1 ? "" : "s"} required.`);
  if (participants.length > rules.maxParticipants) errors.push(`At most ${rules.maxParticipants} players allowed.`);

  for (const p of participants) {
    if (p.score != null) {
      if (!isNum(p.score)) errors.push("Scores must be numbers.");
      else checkScore(rules, p.score, "Score", errors);
    }
    if (p.timeMs != null && (!Number.isInteger(p.timeMs) || p.timeMs <= 0))
      errors.push("Times must be a positive number of milliseconds.");
  }
  if (errors.length) return { ok: false, errors };

  const base = (p: SubmissionParticipant): RawParticipant => ({
    playerId: p.playerId,
    teamIndex: p.teamIndex ?? null,
    placement: null,
    absolutePosition: p.absolutePosition ?? null,
    score: p.score ?? null,
    timeMs: p.timeMs ?? null,
  });

  switch (rules.format) {
    case "fastest_time": {
      const p = participants[0]!;
      if (p.timeMs == null) return { ok: false, errors: ["A time is required."] };
      return { ok: true, value: { participants: [{ ...base(p), placement: 1 }], teams: [] } };
    }
    case "highest_score":
    case "lowest_score": {
      const p = participants[0]!;
      if (p.score == null) return { ok: false, errors: ["A score is required."] };
      return { ok: true, value: { participants: [{ ...base(p), placement: 1 }], teams: [] } };
    }
    case "head_to_head":
    case "outcome_only": {
      const [a, b] = participants as [SubmissionParticipant, SubmissionParticipant];
      const scored = [a.score, b.score].filter((s) => s != null).length;
      let pa: number, pb: number;
      if (rules.format === "head_to_head" && scored === 2) {
        if (a.score! === b.score!) {
          if (!rules.allowDraws) return { ok: false, errors: ["Draws are not permitted in this category."] };
          pa = pb = 1;
        } else {
          pa = a.score! > b.score! ? 1 : 2;
          pb = pa === 1 ? 2 : 1;
        }
        if (a.placement != null && b.placement != null) {
          const explicit = normalizePlaces([a.placement, b.placement]);
          if (explicit[0] !== pa || explicit[1] !== pb)
            return { ok: false, errors: ["The selected winner does not match the scores."] };
        }
      } else {
        if (rules.format === "head_to_head" && scored === 1)
          return { ok: false, errors: ["Enter both scores or neither."] };
        if (rules.format === "head_to_head" && rules.scoreRequired)
          return { ok: false, errors: ["Both scores are required."] };
        if (a.placement == null || b.placement == null) return { ok: false, errors: ["Select the winner."] };
        [pa, pb] = normalizePlaces([a.placement, b.placement]) as [number, number];
        if (pa === pb && !rules.allowDraws) return { ok: false, errors: ["Draws are not permitted in this category."] };
      }
      return {
        ok: true,
        value: { participants: [{ ...base(a), placement: pa }, { ...base(b), placement: pb }], teams: [] },
      };
    }
    case "multiplayer_placement": {
      let places: number[];
      if (rules.placementFrom === "score") {
        // Total points decide the finishing order; entered order and positions are ignored.
        if (participants.some((p) => p.score == null)) return { ok: false, errors: ["Enter every player's total points."] };
        const idx = participants.map((p, i) => ({ s: p.score!, i }));
        const r = rankValues(idx, (x) => x.s, "higher");
        places = idx.map((x) => r.get(x)!);
        if (!rules.allowDraws && new Set(places).size !== places.length)
          return { ok: false, errors: ["Tied totals are not permitted in this category."] };
        return {
          ok: true,
          value: { participants: participants.map((p, i) => ({ ...base(p), absolutePosition: null, placement: places[i]! })), teams: [] },
        };
      }
      if (participants.every((p) => p.placement != null)) {
        places = normalizePlaces(participants.map((p) => p.placement!));
      } else if (participants.every((p) => p.absolutePosition != null)) {
        const abs = participants.map((p) => p.absolutePosition!);
        if (new Set(abs).size !== abs.length) return { ok: false, errors: ["In-game positions must be unique."] };
        places = normalizePlaces(abs);
      } else if (participants.every((p) => p.score != null)) {
        const idx = participants.map((p, i) => ({ s: p.score!, i }));
        const r = rankValues(idx, (x) => x.s, "higher");
        places = idx.map((x) => r.get(x)!);
      } else {
        return { ok: false, errors: ["Enter a finishing order for every player."] };
      }
      if (!rules.allowDraws && new Set(places).size !== places.length)
        return { ok: false, errors: ["Tied placements are not permitted in this category."] };
      if (rules.scoreRequired && participants.some((p) => p.score == null))
        return { ok: false, errors: ["Points are required for every player."] };
      return {
        ok: true,
        value: { participants: participants.map((p, i) => ({ ...base(p), placement: places[i]! })), teams: [] },
      };
    }
    case "team": {
      const teamIdx = [...new Set(participants.map((p) => p.teamIndex))];
      if (teamIdx.some((t) => t == null)) return { ok: false, errors: ["Assign every player to a team."] };
      if (teamIdx.length < rules.minTeams) return { ok: false, errors: [`At least ${rules.minTeams} teams required.`] };
      if (teamIdx.length > rules.maxTeams) return { ok: false, errors: [`At most ${rules.maxTeams} teams allowed.`] };
      for (const t of teamIdx) {
        const size = participants.filter((p) => p.teamIndex === t).length;
        if (size < rules.minTeamSize || size > rules.maxTeamSize)
          return { ok: false, errors: [`Teams must have ${rules.minTeamSize}–${rules.maxTeamSize} players.`] };
      }
      const teamRows = (teamIdx as number[]).sort((a, b) => a - b).map((t) => {
        const given = teams.find((x) => x.teamIndex === t);
        return { teamIndex: t, placement: given?.placement ?? null, score: given?.score ?? null };
      });
      for (const t of teamRows) if (t.score != null) checkScore(rules, t.score, "Team score", errors);
      if (errors.length) return { ok: false, errors };
      let places: number[];
      if (teamRows.every((t) => t.score != null)) {
        const r = rankValues(teamRows, (t) => t.score!, "higher");
        places = teamRows.map((t) => r.get(t)!);
      } else if (teamRows.every((t) => t.placement != null)) {
        places = normalizePlaces(teamRows.map((t) => t.placement!));
      } else {
        return { ok: false, errors: ["Enter every team's score, or select the winning team."] };
      }
      if (!rules.allowDraws && new Set(places).size !== places.length)
        return { ok: false, errors: ["Draws are not permitted in this category."] };
      if (rules.scoreRequired && teamRows.some((t) => t.score == null))
        return { ok: false, errors: ["Team scores are required."] };
      const resolvedTeams = teamRows.map((t, i) => ({ ...t, placement: places[i]! }));
      return {
        ok: true,
        value: {
          teams: resolvedTeams,
          participants: participants.map((p) => ({
            ...base(p),
            placement: resolvedTeams.find((t) => t.teamIndex === p.teamIndex)!.placement,
          })),
        },
      };
    }
  }
}

/** Stable chronological ordering used everywhere: played-at, then submitted-at, then id. */
export function compareChrono(
  a: { playedAt: number; submittedAt: number; resultId: string },
  b: { playedAt: number; submittedAt: number; resultId: string },
): number {
  return a.playedAt - b.playedAt || a.submittedAt - b.submittedAt || (a.resultId < b.resultId ? -1 : a.resultId > b.resultId ? 1 : 0);
}

/**
 * Convert stored results into normalized contests. Only official results that
 * count toward careers are included. A parent result (e.g. a Grand Prix) that
 * has official child results (its individual races) is excluded from ratings
 * so the same racing is not rated twice.
 */
export function toContests(results: RawResult[]): Contest[] {
  const official = results.filter((r) => r.status === "official" && r.countsForCareer);
  const poolOf = (r: RawResult) => (r.rules.ratingScope === "category" ? `cat:${r.categoryId}` : `game:${r.gameId}`);
  // A parent (Grand Prix, Hot Seat session) is not rated again when its own children
  // are rated in the same pool; children rated in a separate pool leave it rated.
  const childPools = new Map<string, Set<string>>();
  for (const r of official) {
    if (!r.parentResultId || !r.rules.contributesToRatings) continue;
    if (!childPools.has(r.parentResultId)) childPools.set(r.parentResultId, new Set());
    childPools.get(r.parentResultId)!.add(poolOf(r));
  }
  const contests: Contest[] = official.map((r) => {
    const solo = isSoloFormat(r.rules.format);
    let sides: Side[];
    if (r.rules.format === "team") {
      sides = r.teams.map((t) => ({
        key: `team:${t.teamIndex}`,
        playerIds: r.participants.filter((p) => p.teamIndex === t.teamIndex).map((p) => p.playerId).sort(),
        place: t.placement ?? 1,
        score: t.score,
        timeMs: null,
      }));
    } else {
      sides = r.participants.map((p) => ({
        key: p.playerId,
        playerIds: [p.playerId],
        place: p.placement ?? 1,
        score: p.score,
        timeMs: p.timeMs,
      }));
    }
    sides.sort((a, b) => a.place - b.place || (a.key < b.key ? -1 : 1));
    return {
      resultId: r.id,
      categoryId: r.categoryId,
      gameId: r.gameId,
      format: r.rules.format,
      rules: r.rules,
      ruleVersion: r.ruleVersion,
      playedAt: Date.parse(r.playedAt),
      submittedAt: Date.parse(r.submittedAt),
      kind: solo ? "solo" : "versus",
      sides,
      ratingPool: r.rules.ratingScope === "category" ? `cat:${r.categoryId}` : `game:${r.gameId}`,
      rated: !solo && r.rules.contributesToRatings && !childPools.get(r.id)?.has(poolOf(r)) && sides.length >= 2,
      tournamentMatchId: r.tournamentMatchId,
    };
  });
  return contests.sort(compareChrono);
}
