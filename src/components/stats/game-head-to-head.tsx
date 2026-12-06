import type { Dataset, Snapshot } from "@/lib/domain/engine";
import type { CategoryRef } from "@/lib/domain/types";
import { EmptyState } from "../ui/empty";
import { Panel } from "../ui/panel";
import { CategoryHeadToHead } from "./category-head-to-head";
import { recordCategoryIds, recordsHeldBoard, RecordsHeldTable } from "./records-held";

/**
 * A game's head-to-head tab: player-vs-player records for each competitive
 * category (sessions first), and a leaderboard of individual records held.
 */
export function GameHeadToHead({ d, snap, cats, gameSlug, viewerPlayerId, label, recordsFirst = false }: {
  d: Dataset; snap: Snapshot; cats: CategoryRef[]; gameSlug: string; viewerPlayerId: string | null; label: string; recordsFirst?: boolean;
}) {
  const contestsOf = (id: string) => snap.contests.filter((c) => c.categoryId === id);
  const versusCats = cats
    .filter((c) => snap.contests.some((x) => x.categoryId === c.id && x.kind === "versus"))
    .sort((a, b) => {
      const ra = contestsOf(a.id)[0]?.rules, rb = contestsOf(b.id)[0]?.rules;
      // Sessions and categories that count in the general head-to-head come first.
      return Number(Boolean(rb?.sessionRacesCategory)) - Number(Boolean(ra?.sessionRacesCategory))
        || Number(rb?.countsInHeadToHead !== false) - Number(ra?.countsInHeadToHead !== false)
        || a.displayOrder - b.displayOrder;
    });

  // Records held: current house bests in this game's individual-performance categories.
  const catIds = new Set(cats.map((c) => c.id));
  const soloIds = new Set([...recordCategoryIds(snap)].filter((id) => catIds.has(id)));
  const board = recordsHeldBoard(snap, soloIds);

  const recordsPanel = soloIds.size > 0 && (
    <Panel title={`${label} records held`} note="Current house records; a tied record counts for each holder" bodyClassName="px-4 pb-2 pt-1">
      <RecordsHeldTable d={d} board={board} viewerPlayerId={viewerPlayerId} playedLabel={gameSlug === "trackmania" ? "Tracks driven" : "Categories played"} />
    </Panel>
  );

  return (
    <div className="grid gap-4">
      {versusCats.length === 0 && board.length === 0 && <Panel><EmptyState title="Nothing to compare yet">Player-vs-player records appear once results are recorded.</EmptyState></Panel>}
      {recordsFirst && recordsPanel}
      {versusCats.map((c) => {
        const rules = contestsOf(c.id)[0]!.rules;
        return (
          <Panel key={c.id} title={c.name}
            note={rules.sessionRacesCategory ? "Sessions · the most race wins takes the session" : rules.countsInHeadToHead === false ? "Individual races · separate from the general head-to-head" : undefined}>
            <CategoryHeadToHead d={d} contests={contestsOf(c.id)} gameSlug={gameSlug} highlight={viewerPlayerId} />
          </Panel>
        );
      })}
      {!recordsFirst && recordsPanel}
    </div>
  );
}
