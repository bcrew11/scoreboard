import type { CategoryRules, ScoringFormat } from "./rules";

export type ResultStatus = "official" | "pending" | "disputed" | "rejected" | "voided";

export interface PlayerRef {
  id: string;
  displayName: string;
  slug: string;
  avatarUrl?: string | null;
  joinedAt: string;
  archived: boolean;
}

export interface GameRef {
  id: string;
  slug: string;
  name: string;
  displayOrder: number;
  archived: boolean;
  includeInOverall: boolean;
  weight: number;
}

export interface CategoryRef {
  id: string;
  gameId: string;
  slug: string;
  name: string;
  displayOrder: number;
  archived: boolean;
  /** Optional grouping, e.g. a Trackmania campaign ("Fall 2026"). */
  groupLabel?: string | null;
  /** Higher groups are newer and listed first. */
  groupOrder?: number;
}

/** A participant row as stored. */
export interface RawParticipant {
  playerId: string;
  teamIndex: number | null;
  /** Relative placement among house players (1 = best). */
  placement: number | null;
  /** In-game absolute finishing position (may include CPU players). */
  absolutePosition: number | null;
  score: number | null;
  timeMs: number | null;
}

export interface RawTeam {
  teamIndex: number;
  placement: number | null;
  score: number | null;
}

/** A result as stored, joined with the rule version it was recorded under. */
export interface RawResult {
  id: string;
  categoryId: string;
  gameId: string;
  rules: CategoryRules;
  ruleVersion: number;
  playedAt: string; // ISO, UTC
  submittedAt: string; // ISO, UTC
  status: ResultStatus;
  parentResultId: string | null;
  tournamentMatchId: string | null;
  /** False when this is a tournament match from a tournament that doesn't count toward careers. */
  countsForCareer: boolean;
  participants: RawParticipant[];
  teams: RawTeam[];
  notes?: string | null;
  /** Storage path of the record photo, when one was attached. */
  proofPath?: string | null;
}

export interface Side {
  /** Stable key: player id for individuals, `team:<index>` for teams. */
  key: string;
  playerIds: string[];
  /** 1-based placement among the sides in this contest; ties share a place. */
  place: number;
  score: number | null;
  timeMs: number | null;
}

/** A normalized contest that every statistic is derived from. */
export interface Contest {
  resultId: string;
  categoryId: string;
  gameId: string;
  format: ScoringFormat;
  rules: CategoryRules;
  ruleVersion: number;
  playedAt: number; // epoch ms
  submittedAt: number;
  /** "versus": two or more opposing sides. "solo": one player's individual performance. */
  kind: "versus" | "solo";
  sides: Side[];
  ratingPool: string;
  rated: boolean;
  tournamentMatchId: string | null;
}

export type Outcome = "win" | "loss" | "draw";
