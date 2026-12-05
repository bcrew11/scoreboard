import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRules } from "../../domain/rules";
import { buildImport, importKey, parseCsv } from "../csv";

const cats = [
  { id: "c-stb", gameSlug: "sack-the-boot", slug: "match", rules: parseRules({ format: "head_to_head", minParticipants: 2, maxParticipants: 2, scoreRequired: true }) },
  { id: "c-tm", gameSlug: "trackmania", slug: "a01", rules: parseRules({ format: "fastest_time", minParticipants: 1, maxParticipants: 1 }) },
];
const players = [{ id: "p1", slug: "alex" }, { id: "p2", slug: "blake" }];

describe("historical import", () => {
  it("parses quoted CSV", () => {
    assert.deepEqual(parseCsv('a,b\n"x, y","say ""hi"""\r\n'), [["a", "b"], ["x, y", 'say "hi"']]);
  });
  it("groups rows into results and validates them", () => {
    const csv = `result,played_at,game,category,player,score,time\n1,2026-09-01T20:00:00Z,sack-the-boot,match,alex,7,\n1,2026-09-01T20:00:00Z,sack-the-boot,match,blake,3,\n2,2026-09-02,trackmania,a01,alex,,0:42.381\n3,2026-09-02,sack-the-boot,match,alex,4,\n3,2026-09-02,sack-the-boot,match,nobody,4,`;
    const { results } = buildImport(csv, cats, players);
    assert.equal(results.length, 3);
    assert.deepEqual(results[0]!.errors, []);
    assert.equal(results[1]!.participants[0]!.timeMs, 42381);
    assert.ok(results[2]!.errors.some((e) => e.includes("nobody")));
  });
  it("produces stable idempotency keys", async () => {
    const csv = `result,played_at,game,category,player,score\n1,2026-09-01,sack-the-boot,match,alex,7\n1,2026-09-01,sack-the-boot,match,blake,3`;
    const a = buildImport(csv, cats, players).results[0]!;
    const b = buildImport(csv.replace("result", "result"), cats, players).results[0]!;
    assert.equal(await importKey(a), await importKey(b));
    assert.match(await importKey(a), /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
