import assert from "node:assert/strict";
import { test } from "node:test";
import { currentCampaignLabel } from "../mappers";
test("campaign labels", () => {
  assert.equal(currentCampaignLabel(new Date("2026-01-10T00:00:00Z")), null);
  assert.equal(currentCampaignLabel(new Date("2026-02-01T00:00:00Z")), "Winter 2026");
  assert.equal(currentCampaignLabel(new Date("2026-05-01T00:00:00Z")), "Spring 2026");
  assert.equal(currentCampaignLabel(new Date("2026-12-05T00:00:00Z")), "Fall 2026");
  assert.equal(currentCampaignLabel(new Date("2027-01-02T00:00:00Z")), "Winter 2027");
});
