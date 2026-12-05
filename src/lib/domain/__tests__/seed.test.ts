import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { categoryRulesSchema } from "../rules";

describe("production seed", () => {
  it("every seeded category's rules are valid", () => {
    const sql = readFileSync(join(process.cwd(), "supabase/seed/production_games.sql"), "utf8");
    const blocks = [...sql.matchAll(/'(\{"format"[\s\S]*?\})'/g)].map((m) => m[1]!);
    const vars = [...sql.matchAll(/jsonb := '(\{[\s\S]*?\})';/g)].map((m) => m[1]!);
    const all = [...blocks, ...vars];
    assert.ok(all.length >= 9);
    for (const json of all) {
      const parsed = categoryRulesSchema.safeParse(JSON.parse(json));
      assert.ok(parsed.success, `${json}\n${parsed.success ? "" : JSON.stringify(parsed.error.issues)}`);
    }
  });
});
