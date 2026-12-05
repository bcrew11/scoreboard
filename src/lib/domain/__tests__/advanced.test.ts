import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rankChangeActivity, recordActivity, resultActivity } from "../activity";
import { computeRatings } from "../elo";
import { buildNames, buildSnapshot, type Dataset } from "../engine";
import { toContests } from "../normalize";
import { computeRecords, soloLeaderboard } from "../records";
import { computeStandings } from "../standings";
import {
  champion, eliminationPlacements, topoSort, generateSkeleton, resolveBracket, roundRobinStandings, seedOrder, seedPlayers, type SeriesWins,
} from "../tournaments";
import type { CategoryRef, GameRef, PlayerRef } from "../types";
import { BOWL, day, h2h, race, result, TIME } from "./fixtures";

const time = (pid: string, ms: number, d: string, cat = "track1") =>
  result(TIME, [{ playerId: pid, timeMs: ms }], { playedAt: d, categoryId: cat, gameId: "tm" });

describe("record detection and history", () => {
  it("establishes personal and house records for Trackmania times", () => {
    const { records, personalBests } = computeRecords(toContests([
      time("A", 45000, day(1)), time("B", 44000, day(2)), time("A", 43500, day(3)), time("A", 44100, day(4)),
    ]));
    const rec = records.find((r) => r.key === "best:track1")!;
    assert.equal(rec.current.value, 43500);
    assert.equal(rec.current.holders[0]!.playerId, "A");
    assert.deepEqual(rec.history.map((h) => h.value), [45000, 44000, 43500]);
    assert.equal(rec.history[1]!.improvement, 1000);
    assert.ok(rec.history[0]!.brokenAt != null);
    const pbA = personalBests.find((p) => p.playerId === "A")!;
    assert.equal(pbA.best, 43500);
    assert.equal(pbA.attempts, 3);
    assert.equal(pbA.progression.length, 2);
    const board = soloLeaderboard(personalBests, "track1");
    assert.deepEqual(board.map((b) => [b.playerId, b.rank, b.gapToRecord]), [["A", 1, 0], ["B", 2, 500]]);
  });

  it("records ties as co-holders without breaking the record", () => {
    const { records } = computeRecords(toContests([
      result(BOWL, [{ playerId: "A", score: 210 }], { playedAt: day(1), categoryId: "bowl" }),
      result(BOWL, [{ playerId: "B", score: 210 }], { playedAt: day(2), categoryId: "bowl" }),
    ]));
    const r = records.find((x) => x.key === "best:bowl")!;
    assert.equal(r.history.length, 1);
    assert.deepEqual(r.current.holders.map((h) => h.playerId), ["A", "B"]);
  });

  it("rebuilds history chronologically for retroactive entries", () => {
    const base = [time("A", 45000, day(5)), time("B", 44000, day(6))];
    const retro = time("C", 43000, day(1));
    const { records } = computeRecords(toContests([...base, retro]));
    const rec = records.find((r) => r.key === "best:track1")!;
    assert.equal(rec.history.length, 1, "C held the record from day 1; later times never beat it");
    assert.equal(rec.current.holders[0]!.playerId, "C");
  });

  it("tracks streak, margin and most-first-place records", () => {
    const { records } = computeRecords(toContests([
      h2h("A", 10, "B", 2, day(1)), h2h("A", 3, "B", 2, day(2)), h2h("A", 3, "B", 2, day(3)), h2h("B", 9, "A", 0, day(4)),
      race(["C", "A"], day(5), { categoryId: "race" }), race(["C", "A"], day(6), { categoryId: "race" }),
    ]));
    assert.equal(records.find((r) => r.key === "streak:game")!.current.value, 3);
    const margin = records.find((r) => r.key === "margin:cat")!;
    assert.equal(margin.current.value, 9);
    assert.equal(margin.current.holders[0]!.playerId, "B");
    const firsts = records.find((r) => r.key === "firsts:race")!;
    assert.equal(firsts.current.value, 2);
    assert.equal(firsts.history.length, 1, "a sole holder extending their own count does not create history entries");
  });
});

const players: PlayerRef[] = ["A", "B", "C", "D"].map((id) => ({ id, displayName: `Player ${id}`, slug: id.toLowerCase(), joinedAt: day(1), archived: false }));
const games: GameRef[] = [
  { id: "g1", slug: "g1", name: "Sack the Boot", displayOrder: 1, archived: false, includeInOverall: true, weight: 1 },
  { id: "tm", slug: "tm", name: "Trackmania", displayOrder: 2, archived: false, includeInOverall: true, weight: 1 },
];
const categories: CategoryRef[] = [
  { id: "cat", gameId: "g1", slug: "match", name: "Match", displayOrder: 1, archived: false },
  { id: "track1", gameId: "tm", slug: "t1", name: "Track 1", displayOrder: 1, archived: false },
  { id: "track2", gameId: "tm", slug: "t2", name: "Track 2", displayOrder: 2, archived: false },
];

describe("ranking normalization and championship eligibility", () => {
  const results = [
    h2h("A", 5, "B", 1, day(1), { gameId: "g1" }), h2h("A", 5, "B", 1, day(2), { gameId: "g1" }), h2h("A", 5, "B", 1, day(3), { gameId: "g1" }),
    h2h("C", 5, "A", 1, day(4), { gameId: "g1" }), h2h("C", 5, "B", 1, day(5), { gameId: "g1" }), h2h("C", 5, "B", 1, day(6), { gameId: "g1" }),
    time("A", 40000, day(7)), time("B", 41000, day(7)), time("A", 39000, day(8)), time("B", 38000, day(8), "track2"), time("A", 39500, day(9), "track2"), time("A", 39400, day(9), "track2"),
  ];
  const contests = toContests(results);
  const ratings = computeRatings(contests);
  const { personalBests } = computeRecords(contests);

  it("normalizes per game to 0–100 and combines with equal weights", () => {
    const rows = computeStandings(["A", "B", "C", "D"], games, categories, contests, ratings, personalBests, { minContestsPerGame: 3, minGames: 2, minCategoriesPerGame: 1 });
    const a = rows.find((r) => r.playerId === "A")!;
    assert.equal(a.eligible, true);
    assert.equal(a.gamesCounted, 2);
    for (const c of a.contributions) assert.ok(c.score >= 0 && c.score <= 100);
    const tm = a.contributions.find((c) => c.gameId === "tm")!;
    assert.equal(tm.score, 50, "first on track1 (100) and second on track2 (0)");
    const expected = a.contributions.reduce((s, c) => s + c.score, 0) / 2;
    assert.ok(Math.abs(a.score! - expected) < 1e-9);
  });

  it("does not treat missing participation as a loss and shows eligibility", () => {
    const rows = computeStandings(["A", "B", "C", "D"], games, categories, contests, ratings, personalBests, { minContestsPerGame: 3, minGames: 2, minCategoriesPerGame: 1 });
    const c = rows.find((r) => r.playerId === "C")!;
    assert.equal(c.eligible, false);
    assert.equal(c.rank, null);
    assert.match(c.reason!, /Needs 2/);
    const d = rows.find((r) => r.playerId === "D")!;
    assert.equal(d.reason, "No results");
    assert.equal(d.score, null);
    assert.ok(rows.indexOf(c) > rows.findIndex((r) => r.eligible));
  });

  it("respects game weights and exclusions", () => {
    const rows = computeStandings(["A", "B"], games, categories, contests, ratings, personalBests, { minContestsPerGame: 3, minGames: 1, minCategoriesPerGame: 1, weights: { tm: 0 } });
    assert.ok(rows.every((r) => r.contributions.every((c) => c.gameId !== "tm")));
  });
});

let gid = 0;
const g = (winner: string, loser: string) => ({ resultId: `t${gid++}`, players: [winner, loser], winner });
describe("tournaments", () => {
  it("generates standard seed order and byes", () => {
    assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
    const slots = generateSkeleton("single_elimination", 5);
    assert.equal(slots.length, 7);
    const seeds = new Map([[1, "A"], [2, "B"], [3, "C"], [4, "D"], [5, "E"]]);
    const r = resolveBracket(slots, seeds, new Map());
    assert.equal(r.get("W1-0")!.status, "bye");
    assert.equal(r.get("W1-0")!.winner, "A");
    assert.equal(r.get("W1-1")!.status, "ready", "4 v 5");
  });

  it("advances the correct participant and re-resolves when a result is corrected", () => {
    const slots = generateSkeleton("single_elimination", 4);
    const seeds = new Map([[1, "A"], [2, "B"], [3, "C"], [4, "D"]]);
    const series: SeriesWins = new Map([["W1-0", [g("D", "A")]], ["W1-1", [g("B", "C")]]]);
    let r = resolveBracket(slots, seeds, series);
    assert.equal(r.get("W2-0")!.playerA, "D");
    assert.equal(r.get("W2-0")!.playerB, "B");
    series.set("W2-0", [g("B", "D")]);
    r = resolveBracket(slots, seeds, series);
    assert.equal(champion("single_elimination", r), "B");
    // Correction: the first-round match is changed so A actually won.
    series.set("W1-0", [g("A", "D")]);
    r = resolveBracket(slots, seeds, series);
    assert.equal(r.get("W2-0")!.playerA, "A");
    assert.equal(r.get("W2-0")!.status, "ready", "B's final win over D no longer applies to the A v B final");
    assert.equal(champion("single_elimination", r), null);
    assert.equal(r.get("W2-0")!.staleResultIds.length, 1, "flagged for review");
  });

  it("supports best-of series", () => {
    const slots = generateSkeleton("single_elimination", 2);
    const seeds = new Map([[1, "A"], [2, "B"]]);
    let r = resolveBracket(slots, seeds, new Map([["W1-0", [g("A", "B"), g("B", "A")]]]), 3);
    assert.equal(r.get("W1-0")!.status, "in_progress");
    r = resolveBracket(slots, seeds, new Map([["W1-0", [g("A", "B"), g("B", "A"), g("A", "B")]]]), 3);
    assert.equal(champion("single_elimination", r), "A");
  });

  it("runs double elimination with a grand-final reset", () => {
    const slots = topoSort([...generateSkeleton("double_elimination", 4)].reverse());
    const seeds = new Map([[1, "A"], [2, "B"], [3, "C"], [4, "D"]]);
    const w = (k: string, p: string, q: string): [string, ReturnType<typeof g>[]] => [k, [g(p, q)]];
    const series: SeriesWins = new Map([w("W1-0", "A", "D"), w("W1-1", "B", "C"), w("W2-0", "A", "B"), w("L1-0", "C", "D"), w("L2-0", "C", "B"), w("GF1-0", "C", "A")]);
    let r = resolveBracket(slots, seeds, series);
    assert.equal(r.get("L1-0")!.playerA, "D");
    assert.equal(r.get("L2-0")!.playerB, "B", "WB final loser drops in");
    assert.equal(r.get("GF1-0")!.playerB, "C");
    assert.equal(r.get("GF2-0")!.status, "ready", "losers-bracket side won game one, so a reset is needed");
    series.set("GF2-0", [g("A", "C")]);
    r = resolveBracket(slots, seeds, series);
    assert.equal(champion("double_elimination", r), "A");
    const places = eliminationPlacements("double_elimination", r, seeds);
    assert.deepEqual(places.slice(0, 2).map((p) => p.playerId), ["A", "C"]);
  });

  it("round robin schedules every pair once and ranks by wins then head-to-head", () => {
    const slots = generateSkeleton("round_robin", 3);
    assert.equal(slots.length, 3);
    const seeds = new Map([[1, "A"], [2, "B"], [3, "C"]]);
    const keyFor = (x: number, y: number) => slots.find((s) => s.a.type === "seed" && s.b.type === "seed" && s.a.seed === Math.min(x, y) && s.b.seed === Math.max(x, y))!.key;
    const series: SeriesWins = new Map([[keyFor(1, 2), [g("B", "A")]], [keyFor(2, 3), [g("C", "B")]], [keyFor(1, 3), [g("A", "C")]]]);
    const r = resolveBracket(slots, seeds, series);
    const table = roundRobinStandings(r, seeds);
    assert.ok(table.every((t) => t.wins === 1));
    assert.equal(table.length, 3);
  });

  it("seeds reproducibly", () => {
    const ids = ["A", "B", "C", "D", "E"];
    assert.deepEqual(seedPlayers("random", ids, { randomSeed: 42 }), seedPlayers("random", ids, { randomSeed: 42 }));
    assert.deepEqual(seedPlayers("rating", ids, { ratings: new Map([["C", 1700], ["E", 1600]]) }).slice(0, 2), ["C", "E"]);
  });
});

describe("engine: corrections, filters and activity", () => {
  const dataset = (results: Dataset["results"]): Dataset => ({ players, games, categories, seasons: [], results });

  it("a corrected historical result rebuilds affected statistics", () => {
    const r1 = h2h("A", 5, "B", 1, day(1), { gameId: "g1" });
    const r2 = h2h("A", 5, "B", 1, day(2), { gameId: "g1" });
    const before = buildSnapshot(dataset([r1, r2]));
    const corrected = { ...r1, participants: r1.participants.map((p) => ({ ...p, placement: p.playerId === "A" ? 2 : 1, score: p.playerId === "A" ? 1 : 5 })) };
    const after = buildSnapshot(dataset([corrected, r2]));
    const ra = (s: typeof before) => s.careerRatings.pools.get("game:g1")!.get("A")!.rating;
    assert.ok(ra(before) > ra(after));
    assert.equal(after.records.records.find((r) => r.key === "streak:game" || r.key === "streak:g1")!.current.value, 1);
    assert.ok(!after.milestones.some((m) => m.playerId === "A" && m.label === "First career victory" && m.resultId === r1.id));
  });

  it("filters by date and game while keeping career ratings continuous", () => {
    const s = buildSnapshot(dataset([h2h("A", 5, "B", 1, day(1), { gameId: "g1" }), h2h("B", 5, "A", 1, day(10), { gameId: "g1" })]), { from: Date.parse(day(5)) });
    assert.equal(s.contests.length, 1);
    assert.equal(s.allContests.length, 2);
    assert.equal(s.careerRatings.events.length, 4);
    assert.equal(s.windowRatings.events.length, 2);
  });

  it("produces deterministic activity text", () => {
    const names = buildNames({ players, games, categories });
    const c = toContests([h2h("A", 7, "B", 3, day(1), { gameId: "g1" })])[0]!;
    const text = resultActivity(c, names).tokens.map((t) => (typeof t === "string" ? t : t.text)).join("");
    assert.equal(text, "Player A defeated Player B, 7–3 in Sack the Boot · Match.");
    const { records } = computeRecords(toContests([time("A", 42381, day(1))]));
    const rec = recordActivity(records[0]!, names, (_r, v) => String(v / 1000));
    assert.equal(rec[0]!.tokens.map((t) => (typeof t === "string" ? t : t.text)).join(""), "Player A set the first Trackmania · Track 1 record of 42.381.");
    const ev = computeRatings(toContests([h2h("A", 1, "B", 0, day(1), { gameId: "g1" }), h2h("B", 1, "A", 0, day(2), { gameId: "g1" }), h2h("B", 1, "A", 0, day(3), { gameId: "g1" })])).events;
    const moves = rankChangeActivity(ev, names);
    assert.ok(moves.some((m) => m.playerIds[0] === "B" && m.tokens.join("").includes("moved from second to first")));
  });
});
