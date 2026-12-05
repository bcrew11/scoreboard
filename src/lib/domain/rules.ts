/**
 * Category scoring rules.
 *
 * A category's rules are stored as a versioned JSON document
 * (`category_rule_versions.rules`). Every result references the rule version
 * that was in effect when it was recorded, so historical results stay
 * interpretable after the rules change.
 */
import { z } from "zod";

export const SCORING_FORMATS = [
  "head_to_head",
  "multiplayer_placement",
  "highest_score",
  "lowest_score",
  "fastest_time",
  "team",
  "outcome_only",
] as const;
export type ScoringFormat = (typeof SCORING_FORMATS)[number];

export const FORMAT_LABELS: Record<ScoringFormat, string> = {
  head_to_head: "Head-to-head",
  multiplayer_placement: "Multiplayer placement",
  highest_score: "Highest score",
  lowest_score: "Lowest score",
  fastest_time: "Fastest time",
  team: "Team competition",
  outcome_only: "Outcome only",
};

/** Formats where every result is one player's individual performance. */
export const SOLO_FORMATS: ReadonlySet<ScoringFormat> = new Set([
  "highest_score",
  "lowest_score",
  "fastest_time",
]);

export const isSoloFormat = (f: ScoringFormat) => SOLO_FORMATS.has(f);

export const categoryRulesSchema = z
  .object({
    format: z.enum(SCORING_FORMATS),
    minParticipants: z.number().int().min(1).max(64),
    maxParticipants: z.number().int().min(1).max(64),
    /** Team formats only. */
    minTeams: z.number().int().min(2).max(16).default(2),
    maxTeams: z.number().int().min(2).max(16).default(2),
    minTeamSize: z.number().int().min(1).max(16).default(1),
    maxTeamSize: z.number().int().min(1).max(16).default(4),
    /** Whether a numeric score must be entered (ignored for fastest_time, which always needs a time). */
    scoreRequired: z.boolean().default(false),
    allowDraws: z.boolean().default(false),
    scoreMin: z.number().nullable().default(null),
    scoreMax: z.number().nullable().default(null),
    /** Display unit, e.g. "pts", "strokes". */
    unit: z.string().max(16).default(""),
    decimals: z.number().int().min(0).max(3).default(0),
    /** Points awarded by relative placement (index 0 = 1st). Optional, multiplayer only. */
    placementPoints: z.array(z.number()).max(64).default([]),
    /**
     * How multiplayer finishing order is decided: the order entered (races), or
     * total points (e.g. Mario Kart VS: any number of races, only total points count).
     */
    placementFrom: z.enum(["order", "score"]).default("order"),
    /**
     * Whether results count toward the general head-to-head records and matrix.
     * Off for categories with their own player-vs-player records (Hot Seat races).
     */
    countsInHeadToHead: z.boolean().default(true),
    /**
     * Session categories (e.g. Hot Seat): the slug of the category in the same game
     * where the session's individual races are saved. The session is ranked by race wins.
     */
    sessionRacesCategory: z.string().max(60).nullable().default(null),
    /** Hidden from the game list when adding a result (entered through its session instead). */
    hideInEntry: z.boolean().default(false),
    /** Solo formats: a result that sets or ties the house record must include a photo. */
    requireRecordProof: z.boolean().default(false),
    /** Record the in-game absolute finishing position (e.g. Mario Kart position among 12 including CPUs). */
    trackAbsolutePosition: z.boolean().default(false),
    contributesToRecords: z.boolean().default(true),
    contributesToRatings: z.boolean().default(true),
    establishesRecords: z.boolean().default(true),
    pairwiseFromPlacements: z.boolean().default(true),
    /** Ratings pool: shared across the game's categories, or separate per category. */
    ratingScope: z.enum(["game", "category"]).default("game"),
    kFactor: z.number().min(1).max(100).default(32),
    /** Contests required before a rating stops being provisional. */
    provisionalContests: z.number().int().min(0).max(100).default(5),
    /** Contests (or attempts for solo formats) required to appear as ranked. */
    minContestsForRanking: z.number().int().min(0).max(1000).default(3),
    labels: z
      .object({
        score: z.string().max(32).optional(),
        time: z.string().max(32).optional(),
        placement: z.string().max(32).optional(),
      })
      .default({}),
    /** Ordered tiebreakers for category leaderboards. */
    tiebreakers: z
      .array(z.enum(["rating", "win_pct", "contests", "head_to_head", "earliest"]))
      .default(["rating", "win_pct", "contests"]),
  })
  .superRefine((r, ctx) => {
    if (r.maxParticipants < r.minParticipants)
      ctx.addIssue({ code: "custom", path: ["maxParticipants"], message: "Must be at least the minimum." });
    if (r.format === "head_to_head" || r.format === "outcome_only") {
      if (r.minParticipants !== 2 || r.maxParticipants !== 2)
        ctx.addIssue({ code: "custom", path: ["minParticipants"], message: "Head-to-head formats need exactly two players." });
    }
    if (isSoloFormat(r.format) && (r.minParticipants !== 1 || r.maxParticipants !== 1))
      ctx.addIssue({ code: "custom", path: ["minParticipants"], message: "Individual performance formats take one player per result." });
    if (r.placementFrom === "score" && r.format !== "multiplayer_placement")
      ctx.addIssue({ code: "custom", path: ["placementFrom"], message: "Ranking by points applies to multiplayer placement only." });
    if (r.sessionRacesCategory && (r.format !== "multiplayer_placement" || r.placementFrom !== "score"))
      ctx.addIssue({ code: "custom", path: ["sessionRacesCategory"], message: "Sessions must be multiplayer placement ranked by points (race wins)." });
    if (r.requireRecordProof && !isSoloFormat(r.format))
      ctx.addIssue({ code: "custom", path: ["requireRecordProof"], message: "Record photos apply to individual performance formats only." });
    if (r.format === "multiplayer_placement" && r.minParticipants < 2)
      ctx.addIssue({ code: "custom", path: ["minParticipants"], message: "Multiplayer placement needs at least two players." });
    if (r.format === "team" && r.maxTeams < r.minTeams)
      ctx.addIssue({ code: "custom", path: ["maxTeams"], message: "Must be at least the minimum." });
    if (r.scoreMin != null && r.scoreMax != null && r.scoreMax < r.scoreMin)
      ctx.addIssue({ code: "custom", path: ["scoreMax"], message: "Must be at least the minimum score." });
  });

export type CategoryRules = z.infer<typeof categoryRulesSchema>;
export type CategoryRulesInput = z.input<typeof categoryRulesSchema>;

export function parseRules(input: unknown): CategoryRules {
  return categoryRulesSchema.parse(input);
}

/** Which direction is better for a solo format. */
export function betterDirection(format: ScoringFormat): "higher" | "lower" {
  return format === "highest_score" ? "higher" : "lower";
}

/** Sensible defaults for a new category of a given format. */
export function defaultRules(format: ScoringFormat): CategoryRules {
  const base: CategoryRulesInput = { format, minParticipants: 2, maxParticipants: 2 };
  switch (format) {
    case "head_to_head":
      return parseRules({ ...base, scoreRequired: true });
    case "outcome_only":
      return parseRules({ ...base, allowDraws: false });
    case "multiplayer_placement":
      return parseRules({ ...base, maxParticipants: 12 });
    case "team":
      return parseRules({ ...base, minParticipants: 2, maxParticipants: 8, minTeamSize: 1, maxTeamSize: 4 });
    case "fastest_time":
      return parseRules({ ...base, minParticipants: 1, maxParticipants: 1, decimals: 3, contributesToRatings: false });
    case "highest_score":
    case "lowest_score":
      return parseRules({ ...base, minParticipants: 1, maxParticipants: 1, scoreRequired: true, contributesToRatings: false });
  }
}

/** Whether a solo value sets or ties the current best (null best means no record yet). */
export function setsOrTiesRecord(format: ScoringFormat, value: number, best: number | null): boolean {
  if (best == null) return true;
  return betterDirection(format) === "higher" ? value >= best : value <= best;
}
