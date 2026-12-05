/** Seasons. A result belongs to the season in which it was played, never when it was entered. */
export interface SeasonRef {
  id: string;
  name: string;
  /** Inclusive start, ISO UTC. */
  startsAt: string;
  /** Exclusive end, ISO UTC. */
  endsAt: string;
  status: "open" | "closed";
  eligibleGameIds: string[] | null;
  championPlayerId: string | null;
}

export function inSeason(playedAt: number, s: SeasonRef): boolean {
  return playedAt >= Date.parse(s.startsAt) && playedAt < Date.parse(s.endsAt);
}

export function seasonFor(playedAt: number, seasons: SeasonRef[]): SeasonRef | null {
  return seasons.find((s) => inSeason(playedAt, s)) ?? null;
}

/** The season containing `now`, or else the most recently started one. */
export function currentSeason(seasons: SeasonRef[], now = Date.now()): SeasonRef | null {
  const active = seasons.find((s) => inSeason(now, s));
  if (active) return active;
  const started = seasons.filter((s) => Date.parse(s.startsAt) <= now).sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
  return started[0] ?? null;
}

export function seasonsOverlap(a: Pick<SeasonRef, "startsAt" | "endsAt">, b: Pick<SeasonRef, "startsAt" | "endsAt">): boolean {
  return Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(b.startsAt) < Date.parse(a.endsAt);
}
