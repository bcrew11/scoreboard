import { milestoneActivity, rankChangeActivity, recordActivity, resultActivity, type ActivityItem } from "@/lib/domain/activity";
import type { Dataset, Snapshot } from "@/lib/domain/engine";
import type { ActivityEventRow } from "@/lib/data/load";
import type { TournamentState } from "@/lib/data/mappers";
import { recordValue } from "@/lib/view";

/** Assemble the chronological activity feed from derived events and stored administrative events. */
export function buildActivity(d: Dataset, snap: Snapshot, events: ActivityEventRow[], tournaments: TournamentState[]): ActivityItem[] {
  const items: ActivityItem[] = [
    ...snap.contests.map((c) => resultActivity(c, snap.names)),
    ...snap.records.records.flatMap((r) => recordActivity(r, snap.names, (rec, v) => recordValue(rec, v, d))),
    ...rankChangeActivity(snap.windowRatings.events, snap.names),
    ...snap.milestones.filter((m) => m.kind !== "tournament").map((m) => milestoneActivity([m], snap.names)[0]!),
  ];
  for (const t of tournaments) {
    if (t.tournament.status === "complete" && t.champion)
      items.push({
        id: `tournament:${t.tournament.id}`, type: "tournament", at: Date.parse(t.tournament.completed_at ?? t.tournament.created_at), gameId: null, playerIds: [t.champion],
        tokens: [{ text: snap.names.player(t.champion), link: { kind: "player", id: t.champion } }, " won ", { text: t.tournament.name, link: { kind: "tournament", id: t.tournament.id } }, "."],
      });
  }
  for (const e of events) {
    if (e.type === "correction" || e.type === "void" || e.type === "restore") {
      const verb = e.type === "correction" ? "was corrected" : e.type === "void" ? "was voided" : "was restored";
      items.push({
        id: `event:${e.id}`, type: "correction", at: Date.parse(e.at), gameId: null, playerIds: [],
        tokens: ["A ", e.result_id ? { text: "previous result", link: { kind: "result", id: e.result_id } } : "previous result", ` ${verb}.`],
      });
    }
  }
  return items.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
}
