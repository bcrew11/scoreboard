import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contestDeltas, computeRatings, eloUpdate, expectedScore, INITIAL_RATING } from "../elo";
import { formatPct, formatTime, parseTime } from "../format";
import { resolveSubmission, toContests } from "../normalize";
import { defaultRules, parseRules } from "../rules";
import { currentSeason, seasonFor, type SeasonRef } from "../seasons";
import { headToHead, headToHeadMatrix, pairwiseOutcomes, playerStats, streaks } from "../stats";
import { day, h2h, race, result, H2H, RACE } from "./fixtures";

describe("win-loss and draws", () => {
  it("derives win-loss-draw records and win percentage from original results", () => {
    const c = toContests([
      h2h("A", 7, "B", 3, day(1)),
      h2h("A", 2, "B", 5, day(2)),
      h2h("A", 4, "B", 4, day(3)),
      h2h("A", 9, "B", 1, day(4)),
    ]);
    const a = playerStats(c, "A");
    assert.equal(a.wins, 2);
    assert.equal(a.losses, 1);
    assert.equal(a.draws, 1);
    assert.equal(a.winPct, 0.5);
    assert.equal(a.pointsPct, 0.625);
    assert.equal(a.pointsFor, 22);
    assert.equal(a.pointsAgainst, 13);
    assert.equal(a.largestVictory?.margin, 8);
    assert.equal(a.closestVictory?.margin, 4);
  });

  it("returns null (not zero) percentages for a player with no results", () => {
    const s = playerStats(toContests([h2h("A", 1, "B", 0, day(1))]), "C");
    assert.equal(s.contests, 0);
    assert.equal(s.winPct, null);
    assert.equal(s.avgPlacement, null);
    assert.equal(s.avgMargin, null);
    assert.equal(s.currentStreak, null);
    assert.equal(formatPct(s.winPct), "—");
  });

  it("rejects draws when the category does not permit them", () => {
    const rules = parseRules({ ...H2H, allowDraws: false });
    const r = resolveSubmission(rules, [{ playerId: "A", score: 3 }, { playerId: "B", score: 3 }]);
    assert.equal(r.ok, false);
  });

  it("derives the winner from scores and rejects a contradicting winner", () => {
    const rules = parseRules(H2H);
    const ok = resolveSubmission(rules, [{ playerId: "A", score: 3 }, { playerId: "B", score: 7 }]);
    assert.ok(ok.ok);
    assert.deepEqual(ok.value.participants.map((p) => p.placement), [2, 1]);
    const bad = resolveSubmission(rules, [{ playerId: "A", score: 3, placement: 1 }, { playerId: "B", score: 7, placement: 2 }]);
    assert.equal(bad.ok, false);
  });

  it("validates score ranges, decimals and duplicates", () => {
    const rules = parseRules({ ...H2H, scoreMin: 0, scoreMax: 10 });
    assert.equal(resolveSubmission(rules, [{ playerId: "A", score: 11 }, { playerId: "B", score: 2 }]).ok, false);
    assert.equal(resolveSubmission(rules, [{ playerId: "A", score: 1.5 }, { playerId: "B", score: 2 }]).ok, false);
    assert.equal(resolveSubmission(rules, [{ playerId: "A", score: 1 }, { playerId: "A", score: 2 }]).ok, false);
  });
});

describe("multiplayer pairwise comparisons", () => {
  it("one four-player race is one contest and six pairwise outcomes", () => {
    const c = toContests([race(["A", "B", "C", "D"], day(1))]);
    assert.equal(c.length, 1);
    const pw = pairwiseOutcomes(c[0]!);
    assert.equal(pw.length, 6);
    const pairs = pw.map((p) => `${p.winner}>${p.loser}`).sort();
    assert.deepEqual(pairs, ["A>B", "A>C", "A>D", "B>C", "B>D", "C>D"]);
    const a = playerStats(c, "A");
    assert.equal(a.contests, 1);
    assert.equal(a.firsts, 1);
    assert.equal(a.wins, 0, "placement contests do not add to the W-L record");
    assert.equal(a.pairwiseWins, 3);
    const d = playerStats(c, "D");
    assert.equal(d.avgPlacement, 4);
    assert.equal(d.podiumPct, 0);
  });

  it("resolves relative placement from absolute in-game positions (CPUs excluded)", () => {
    const rules = parseRules({ ...RACE, trackAbsolutePosition: true });
    const r = resolveSubmission(rules, [
      { playerId: "A", absolutePosition: 7 },
      { playerId: "B", absolutePosition: 2 },
      { playerId: "C", absolutePosition: 11 },
    ]);
    assert.ok(r.ok);
    assert.deepEqual(r.value.participants.map((p) => [p.playerId, p.placement, p.absolutePosition]), [["A", 2, 7], ["B", 1, 2], ["C", 3, 11]]);
  });

  it("handles tied placements consistently when permitted", () => {
    const rules = parseRules({ ...RACE, allowDraws: true });
    const r = resolveSubmission(rules, [{ playerId: "A", placement: 1 }, { playerId: "B", placement: 1 }, { playerId: "C", placement: 3 }]);
    assert.ok(r.ok);
    assert.deepEqual(r.value.participants.map((p) => p.placement), [1, 1, 3]);
    assert.equal(resolveSubmission(parseRules(RACE), [{ playerId: "A", placement: 1 }, { playerId: "B", placement: 1 }]).ok, false);
  });

  it("head-to-head shows direct and pairwise separately", () => {
    const c = toContests([h2h("A", 5, "B", 2, day(1)), race(["B", "C", "A"], day(2)), h2h("A", 1, "B", 4, day(3))]);
    const hh = headToHead(c, "A", "B");
    assert.deepEqual([hh.direct.wins, hh.direct.losses], [1, 1]);
    assert.deepEqual([hh.pairwise.wins, hh.pairwise.losses], [0, 1]);
    assert.equal(hh.meetings, 3);
    assert.equal(hh.currentStreak?.type, "loss");
    assert.equal(hh.currentStreak?.length, 2);
    const m = headToHeadMatrix(c, ["A", "B", "C"]);
    assert.deepEqual(m.A!.B, { wins: 1, losses: 2, draws: 0 });
    assert.deepEqual(m.C!.A, { wins: 1, losses: 0, draws: 0 });
  });
});

describe("team results", () => {
  const TEAM = { format: "team" as const, minParticipants: 2, maxParticipants: 4, minTeamSize: 1, maxTeamSize: 2 };
  it("never compares teammates and counts the team outcome for every member", () => {
    const rules = parseRules(TEAM);
    const r = resolveSubmission(rules, [
      { playerId: "A", teamIndex: 0 }, { playerId: "B", teamIndex: 0 },
      { playerId: "C", teamIndex: 1 }, { playerId: "D", teamIndex: 1 },
    ], [{ teamIndex: 0, score: 6 }, { teamIndex: 1, score: 4 }]);
    assert.ok(r.ok);
    const c = toContests([result(TEAM, r.value.participants, { teams: r.value.teams, playedAt: day(1) })]);
    const pw = pairwiseOutcomes(c[0]!);
    assert.equal(pw.length, 4);
    assert.ok(pw.every((p) => !(p.players.includes("A") && p.players.includes("B"))));
    assert.equal(playerStats(c, "B").wins, 1);
    assert.equal(playerStats(c, "D").losses, 1);
    assert.equal(headToHead(c, "A", "B").meetings, 0);
  });
});

describe("streaks", () => {
  it("tracks current and longest streaks; draws break streaks", () => {
    const s = streaks(["win", "win", "win", "draw", "win", "loss", "loss"]);
    assert.equal(s.longestWin, 3);
    assert.deepEqual(s.current, { type: "loss", length: 2 });
    const c = toContests([h2h("A", 1, "B", 0, day(1)), h2h("A", 1, "B", 0, day(2)), h2h("A", 0, "B", 1, day(3)), h2h("A", 1, "B", 0, day(4))]);
    const a = playerStats(c, "A");
    assert.equal(a.longestWinStreak, 2);
    assert.deepEqual(a.currentStreak, { type: "win", length: 1 });
  });
});

describe("Elo", () => {
  it("uses standard Elo mathematics", () => {
    assert.equal(expectedScore(1500, 1500), 0.5);
    assert.ok(Math.abs(expectedScore(1600, 1400) - 0.7597) < 1e-4);
    assert.equal(eloUpdate(1500, 1500, 1, 32), 1516);
    assert.equal(eloUpdate(1500, 1500, 0.5, 32), 1500);
    assert.equal(eloUpdate(1500, 1500, 0, 32), 1484);
  });

  it("two-sided contest equals standard Elo", () => {
    const [da, db] = contestDeltas([1600, 1400], [2, 1], 32);
    assert.ok(Math.abs(da! - 32 * (0 - expectedScore(1600, 1400))) < 1e-9);
    assert.ok(Math.abs(da! + db!) < 1e-9, "zero-sum");
  });

  it("multiplayer adjustments use pre-match ratings, are order independent, normalized and zero-sum", () => {
    const ratings = [1500, 1550, 1450, 1600];
    const places = [1, 2, 3, 4];
    const d1 = contestDeltas(ratings, places, 32);
    const perm = [2, 0, 3, 1];
    const d2 = contestDeltas(perm.map((i) => ratings[i]!), perm.map((i) => places[i]!), 32);
    perm.forEach((orig, i) => assert.ok(Math.abs(d2[i]! - d1[orig]!) < 1e-9));
    assert.ok(Math.abs(d1.reduce((a, b) => a + b, 0)) < 1e-9);
    // Winner of an equal 8-player lobby gains at most K.
    const eight = contestDeltas(Array(8).fill(1500), [1, 2, 3, 4, 5, 6, 7, 8], 32);
    assert.ok(Math.abs(eight[0]! - 16) < 1e-9, "beating seven equals = K/2, same as one standard win");
    assert.ok(eight[0]! <= 32);
  });

  it("handles ties as half results", () => {
    const d = contestDeltas([1500, 1500, 1500], [1, 1, 3], 32);
    assert.ok(Math.abs(d[0]! - d[1]!) < 1e-9);
    assert.ok(d[2]! < 0);
  });

  it("is deterministic, separate per game, and marks provisional ratings", () => {
    const results = [
      h2h("A", 3, "B", 1, day(1), { gameId: "g1" }),
      race(["B", "A", "C"], day(2), { gameId: "g2" }),
      h2h("A", 3, "B", 1, day(3), { gameId: "g1" }),
    ];
    const s1 = computeRatings(toContests(results));
    const s2 = computeRatings(toContests([...results].reverse()));
    assert.deepEqual(s1.events, s2.events);
    assert.ok(s1.pools.get("game:g1")!.get("A")!.rating > INITIAL_RATING);
    assert.ok(s1.pools.get("game:g2")!.get("B")!.rating > INITIAL_RATING);
    assert.equal(s1.pools.get("game:g1")!.get("A")!.provisional, true);
    assert.equal(s1.pools.get("game:g1")!.get("A")!.peak, null);
  });

  it("does not rate a Grand Prix when its individual races are recorded", () => {
    const gp = race(["A", "B"], day(5, 20), { id: "gp", categoryId: "gp" });
    const r1 = race(["A", "B"], day(5, 19), { parentResultId: "gp" });
    const r2 = race(["B", "A"], day(5, 19.5), { parentResultId: "gp" });
    const s = computeRatings(toContests([gp, r1, r2]));
    assert.equal(s.events.filter((e) => e.resultId === "gp").length, 0);
    assert.equal(s.events.length, 4);
    const lone = computeRatings(toContests([race(["A", "B"], day(6), { id: "gp2" })]));
    assert.equal(lone.events.length, 2);
  });

  it("replays correctly when an earlier result is voided", () => {
    const early = h2h("A", 3, "B", 1, day(1));
    const later = h2h("B", 3, "A", 1, day(2));
    const before = computeRatings(toContests([early, later]));
    const after = computeRatings(toContests([{ ...early, status: "voided" }, later]));
    assert.notEqual(before.pools.get("game:game")!.get("A")!.rating, after.pools.get("game:game")!.get("A")!.rating);
    assert.equal(after.events.length, 2);
    assert.equal(after.pools.get("game:game")!.get("A")!.rating, 1484);
  });

  it("ignores pending, rejected and non-career tournament results", () => {
    const c = toContests([
      h2h("A", 3, "B", 1, day(1), { status: "pending" }),
      h2h("A", 3, "B", 1, day(2), { status: "rejected" }),
      h2h("A", 3, "B", 1, day(3), { countsForCareer: false }),
    ]);
    assert.equal(c.length, 0);
  });
});

describe("time formatting", () => {
  it("formats and parses integer milliseconds", () => {
    assert.equal(formatTime(42381), "42.381");
    assert.equal(formatTime(62381), "1:02.381");
    assert.equal(formatTime(3723004), "1:02:03.004");
    assert.equal(formatTime(5), "0.005");
    assert.equal(formatTime(null), "—");
    assert.equal(parseTime("42.381"), 42381);
    assert.equal(parseTime("1:02.381"), 62381);
    assert.equal(parseTime("1:02.5"), 62500);
    assert.equal(parseTime("1:02:03.004"), 3723004);
    assert.equal(parseTime("1:75.000"), null);
    assert.equal(parseTime("abc"), null);
  });
});

describe("seasons", () => {
  const seasons: SeasonRef[] = [
    { id: "f26", name: "Fall 2026", startsAt: "2026-08-15T05:00:00Z", endsAt: "2026-12-20T06:00:00Z", status: "open", eligibleGameIds: null, championPlayerId: null },
    { id: "s27", name: "Spring 2027", startsAt: "2027-01-10T06:00:00Z", endsAt: "2027-05-15T05:00:00Z", status: "open", eligibleGameIds: null, championPlayerId: null },
  ];
  it("assigns by played-at, with an exclusive end", () => {
    assert.equal(seasonFor(Date.parse("2026-09-01T00:00:00Z"), seasons)?.id, "f26");
    assert.equal(seasonFor(Date.parse("2026-12-20T06:00:00Z"), seasons), null);
    assert.equal(seasonFor(Date.parse("2027-01-10T06:00:00Z"), seasons)?.id, "s27");
    assert.equal(currentSeason(seasons, Date.parse("2026-12-25T00:00:00Z"))?.id, "f26");
  });
});

describe("rules", () => {
  it("provides valid defaults for every format", () => {
    for (const f of ["head_to_head", "multiplayer_placement", "highest_score", "lowest_score", "fastest_time", "team", "outcome_only"] as const)
      assert.equal(defaultRules(f).format, f);
  });
  it("rejects inconsistent participant counts", () => {
    assert.throws(() => parseRules({ format: "head_to_head", minParticipants: 2, maxParticipants: 4 }));
    assert.throws(() => parseRules({ format: "fastest_time", minParticipants: 2, maxParticipants: 2 }));
  });
});

describe("points-ranked multiplayer (Mario Kart VS)", () => {
  const VS = parseRules({ format: "multiplayer_placement", minParticipants: 2, maxParticipants: 12, placementFrom: "score", scoreRequired: true, allowDraws: true });
  it("orders by total points and ignores the entered order", () => {
    const r = resolveSubmission(VS, [
      { playerId: "A", placement: 1, score: 41 }, { playerId: "B", placement: 2, score: 67 }, { playerId: "C", placement: 3, score: 41 },
    ]);
    assert.ok(r.ok);
    assert.deepEqual(r.value.participants.map((p) => [p.playerId, p.placement]), [["A", 2], ["B", 1], ["C", 2]]);
  });
  it("requires every total", () => {
    assert.equal(resolveSubmission(VS, [{ playerId: "A", score: 10 }, { playerId: "B" }]).ok, false);
  });
  it("only applies to multiplayer", () => {
    assert.throws(() => parseRules({ format: "head_to_head", minParticipants: 2, maxParticipants: 2, placementFrom: "score" }));
  });
});

describe("record proof", () => {
  it("detects a new or tied record", async () => {
    const { setsOrTiesRecord } = await import("../rules");
    assert.equal(setsOrTiesRecord("fastest_time", 42000, null), true);
    assert.equal(setsOrTiesRecord("fastest_time", 41999, 42000), true);
    assert.equal(setsOrTiesRecord("fastest_time", 42000, 42000), true);
    assert.equal(setsOrTiesRecord("fastest_time", 42001, 42000), false);
    assert.equal(setsOrTiesRecord("highest_score", 250, 240), true);
    assert.equal(setsOrTiesRecord("lowest_score", 40, 38), false);
  });
});

describe("Hot Seat sessions and races", () => {
  const RACES = { format: "multiplayer_placement" as const, minParticipants: 2, maxParticipants: 8, ratingScope: "category" as const, countsInHeadToHead: false, hideInEntry: true };
  const SESSION = { format: "multiplayer_placement" as const, minParticipants: 2, maxParticipants: 8, placementFrom: "score" as const, scoreRequired: true, allowDraws: true, ratingScope: "category" as const, sessionRacesCategory: "hot-seat-races" };
  const r1 = result(RACES, [{ playerId: "A", placement: 1 }, { playerId: "B", placement: 2 }, { playerId: "C", placement: 3 }], { id: "r1", categoryId: "races", parentResultId: "s1", playedAt: day(3, 20) });
  const r2 = result(RACES, [{ playerId: "B", placement: 1 }, { playerId: "A", placement: 2 }, { playerId: "C", placement: 3 }], { id: "r2", categoryId: "races", parentResultId: "s1", playedAt: day(3, 21) });
  const r3 = result(RACES, [{ playerId: "A", placement: 1 }, { playerId: "C", placement: 2 }, { playerId: "B", placement: 3 }], { id: "r3", categoryId: "races", parentResultId: "s1", playedAt: day(3, 22) });
  const s1 = result(SESSION, [{ playerId: "A", score: 2, placement: 1 }, { playerId: "B", score: 1, placement: 2 }, { playerId: "C", score: 0, placement: 3 }], { id: "s1", categoryId: "session", playedAt: day(3, 23) });
  const c = toContests([r1, r2, r3, s1]);

  it("the session winner gets head-to-head wins; races stay out of the general head-to-head", () => {
    const hh = headToHead(c, "A", "B");
    assert.equal(hh.meetings, 1, "only the session");
    assert.deepEqual([hh.combined.wins, hh.combined.losses], [1, 0]);
    const m = headToHeadMatrix(c, ["A", "B", "C"]);
    assert.deepEqual(m.B!.C, { wins: 1, losses: 0, draws: 0 });
  });

  it("race head-to-head is available separately", () => {
    const races = c.filter((x) => x.categoryId === "races");
    const hh = headToHead(races, "A", "B", { allHeadToHead: true });
    assert.deepEqual([hh.combined.wins, hh.combined.losses], [2, 1]);
    assert.equal(playerStats(races, "A", { allHeadToHead: true }).pairwiseWins, 5);
    assert.equal(playerStats(c, "A").pairwiseWins, 2, "general counts the session only");
  });

  it("rates sessions and races in their own pools", () => {
    const s = computeRatings(c);
    assert.ok(s.events.some((e) => e.resultId === "s1"), "session rated despite having races");
    assert.equal(s.events.filter((e) => e.pool === "cat:races").length, 9);
  });
});
