import type { RatingEvent } from "@/lib/domain/elo";

/** Rating progression rows {x: time, [playerId]: rating} for a pool, carrying values forward. */
export function ratingSeries(events: RatingEvent[], pool: string, playerIds: string[], maxPoints = 200) {
  const evs = events.filter((e) => e.pool === pool);
  const current: Record<string, number> = {};
  const rows: Record<string, number | null>[] = [];
  let i = 0;
  while (i < evs.length) {
    const rid = evs[i]!.resultId;
    const at = evs[i]!.playedAt;
    while (i < evs.length && evs[i]!.resultId === rid) { current[evs[i]!.playerId] = evs[i]!.after; i++; }
    const row: Record<string, number | null> = { x: at };
    for (const p of playerIds) row[p] = current[p] ?? null;
    rows.push(row);
  }
  if (rows.length <= maxPoints) return rows;
  const step = rows.length / maxPoints;
  return Array.from({ length: maxPoints }, (_, k) => rows[Math.min(rows.length - 1, Math.round((k + 1) * step) - 1)]!);
}

/** Pick the pool with the most rated contests (optionally within a game). */
export function busiestPool(events: RatingEvent[], gameId?: string | null, poolGame?: (pool: string) => string | null) {
  const counts = new Map<string, Set<string>>();
  for (const e of events) {
    if (gameId && poolGame && poolGame(e.pool) !== gameId) continue;
    if (!counts.has(e.pool)) counts.set(e.pool, new Set());
    counts.get(e.pool)!.add(e.resultId);
  }
  return [...counts.entries()].sort((a, b) => b[1].size - a[1].size)[0]?.[0] ?? null;
}

/** Weekly activity buckets for the last N weeks. */
export function weeklyCounts(times: number[], weeks = 16, now = Date.now()) {
  const W = 7 * 86_400_000;
  const start = now - weeks * W;
  const buckets = Array.from({ length: weeks }, (_, i) => ({ key: String(i), label: new Date(start + i * W).toLocaleDateString("en-US", { month: "short", day: "numeric" }), value: 0 }));
  for (const t of times) { const i = Math.floor((t - start) / W); if (i >= 0 && i < weeks) buckets[i]!.value++; }
  return buckets;
}
