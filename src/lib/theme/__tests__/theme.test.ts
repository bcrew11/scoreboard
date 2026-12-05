import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contrast, ensureContrast, normalizeHex } from "../color";
import { ACCENTS, BACKGROUNDS, DEFAULT_APPEARANCE, SURFACES, TEAMS, themeVars } from "../presets";

describe("theme", () => {
  it("validates custom HEX input", () => {
    assert.equal(normalizeHex("8cb8f8"), "#8CB8F8");
    assert.equal(normalizeHex("#abc"), "#AABBCC");
    assert.equal(normalizeHex("#12345"), null);
    assert.equal(normalizeHex("blue"), null);
  });

  it("every preset meets AA contrast in both schemes", () => {
    for (const preset of [...ACCENTS, ...TEAMS])
      for (const scheme of ["dark", "light"] as const) {
        const vars = themeVars({ ...DEFAULT_APPEARANCE, accent: preset.id }, scheme);
        for (const key of ["--accent", "--accent-2"]) {
          assert.ok(contrast(vars[key]!, BACKGROUNDS[scheme]) >= 4.5, `${preset.id} ${scheme} ${key} on background`);
          assert.ok(contrast(vars[key]!, SURFACES[scheme]) >= 4.5, `${preset.id} ${scheme} ${key} on surface`);
        }
        assert.ok(contrast(vars["--accent-fg"]!, vars["--accent"]!) >= 4.5, `${preset.id} ${scheme} text on accent`);
      }
  });

  it("derives an accessible blue from Auburn navy and supports swapping roles", () => {
    const v = themeVars({ ...DEFAULT_APPEARANCE, accent: "auburn-tigers" }, "dark");
    assert.equal(v["--accent-raw"], "#E87722");
    assert.notEqual(v["--accent-2"], "#0C2340");
    const swapped = themeVars({ ...DEFAULT_APPEARANCE, accent: "auburn-tigers", swapAccents: true }, "dark");
    assert.equal(swapped["--accent-raw"], "#0C2340");
  });

  it("uses custom colors and falls back on invalid ones", () => {
    assert.equal(themeVars({ ...DEFAULT_APPEARANCE, accent: "custom", customAccent: "#D9FA68" }, "dark")["--accent-raw"], "#D9FA68");
    assert.equal(themeVars({ ...DEFAULT_APPEARANCE, accent: "custom", customAccent: "nope" }, "dark")["--accent-raw"], "#8CB8F8");
    assert.equal(ensureContrast("#000000", "#0A0A0A").length, 7);
  });
});
