/**
 * End-to-end check: rows exported from PostgreSQL → mappers → statistics engine.
 * Usage: psql -Atq -d scoreboard_test -f tests/sql/dump_dataset.sql | tsx tests/sql/engine_e2e.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSnapshot } from "../../src/lib/domain/engine";
import { playerStats } from "../../src/lib/domain/stats";
import { mapCategory, mapGame, mapPlayer, mapResults, mapSeason } from "../../src/lib/data/mappers";

const raw = JSON.parse(readFileSync(0, "utf8"));
const results = mapResults(raw.results, raw.categories, raw.versions, [], []);
const dataset = {
  players: raw.players.map((p: never) => mapPlayer(p)),
  games: raw.games.map(mapGame),
  categories: raw.categories.map(mapCategory),
  seasons: raw.seasons.map(mapSeason),
  results,
};
const t0 = performance.now();
const snap = buildSnapshot(dataset);
const ms = performance.now() - t0;
const official = results.filter((r) => r.status === "official").length;
assert.equal(snap.allContests.length, official);
for (const p of dataset.players) {
  const s = playerStats(snap.allContests, p.id);
  if (s.winPct != null) assert.ok(s.winPct >= 0 && s.winPct <= 1);
  assert.equal(s.wins + s.losses + s.draws, s.twoSided);
}
const ranked = snap.standings.filter((r) => r.rank != null);
for (const r of ranked) assert.ok(r.score! >= 0 && r.score! <= 100);
assert.ok(snap.records.records.length > 0);
// Determinism: a second run is identical.
assert.deepEqual(JSON.stringify(buildSnapshot(dataset).standings), JSON.stringify(snap.standings));
console.log(`${results.length} results → ${snap.allContests.length} official contests, ${snap.careerRatings.events.length} rating events, ${snap.records.records.length} records, ${snap.milestones.length} milestones, ${ranked.length} ranked players in ${ms.toFixed(0)} ms`);
for (const r of snap.standings) console.log(`  ${String(r.rank ?? "–").padStart(2)}  ${snap.names.player(r.playerId).padEnd(12)} ${r.score?.toFixed(1) ?? "—"}  ${r.reason ?? ""}`);
