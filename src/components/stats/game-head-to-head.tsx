import type { Dataset, Snapshot } from "@/lib/domain/engine";
import { isSoloFormat } from "@/lib/domain/rules";
import type { CategoryRef } from "@/lib/domain/types";
import { playerById } from "@/lib/view";
import { PlayerLink } from "../ui/bits";
import { DataTable } from "../ui/data-table";
import { EmptyState } from "../ui/empty";
import { Panel } from "../ui/panel";
import { CategoryHeadToHead } from "./category-head-to-head";

/**
 * A game's head-to-head tab: player-vs-player records for each competitive
 * category (sessions first), and a leaderboard of individual records held.
 */
export function GameHeadToHead({ d, snap, cats, gameSlug, viewerPlayerId, label }: {
  d: Dataset; snap: Snapshot; cats: CategoryRef[]; gameSlug: string; viewerPlayerId: string | null; label: string;
}) {
  const player = playerById(d);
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
  const soloIds = new Set(cats.filter((c) => snap.contests.some((x) => x.categoryId === c.id && x.kind === "solo" && isSoloFormat(x.format))).map((c) => c.id));
  const best = snap.records.records.filter((r) => r.type === "category_best" && r.categoryId && soloIds.has(r.categoryId));
  const rows = new Map<string, { held: number; tied: number; set: number; tracks: number }>();
  const row = (id: string) => { if (!rows.has(id)) rows.set(id, { held: 0, tied: 0, set: 0, tracks: 0 }); return rows.get(id)!; };
  for (const r of best) {
    for (const h of r.current.holders) { row(h.playerId).held++; if (r.current.holders.length > 1) row(h.playerId).tied++; }
    for (const e of r.history) for (const h of e.holders) row(h.playerId).set++;
  }
  for (const pb of snap.records.personalBests) if (soloIds.has(pb.categoryId)) row(pb.playerId).tracks++;
  const board = [...rows.entries()].sort((a, b) => b[1].held - a[1].held || b[1].set - a[1].set || b[1].tracks - a[1].tracks);

  return (
    <div className="grid gap-4">
      {versusCats.length === 0 && board.length === 0 && <Panel><EmptyState title="Nothing to compare yet">Player-vs-player records appear once results are recorded.</EmptyState></Panel>}
      {versusCats.map((c) => {
        const rules = contestsOf(c.id)[0]!.rules;
        return (
          <Panel key={c.id} title={c.name}
            note={rules.sessionRacesCategory ? "Sessions · the most race wins takes the session" : rules.countsInHeadToHead === false ? "Individual races · separate from the general head-to-head" : undefined}>
            <CategoryHeadToHead d={d} contests={contestsOf(c.id)} gameSlug={gameSlug} highlight={viewerPlayerId} />
          </Panel>
        );
      })}
      {soloIds.size > 0 && (
        <Panel title={`${label} records held`} note="Current house records; a tied record counts for each holder" bodyClassName="px-4 pb-2 pt-1">
          {board.length === 0 ? <EmptyState title="No records yet" /> : (
            <DataTable
              columns={[{ label: "#", width: "2.5rem" }, { label: "Player" }, { label: "Records held", align: "right", sortable: true }, { label: "Tied", align: "right", sortable: true, hideBelow: "sm" },
                { label: "Records set", align: "right", sortable: true, title: "Every time this player set or tied a record, including ones since broken" }, { label: "Tracks driven", align: "right", sortable: true, hideBelow: "sm" }]}
              rows={board.map(([id, r], i) => {
                const p = player(id);
                return {
                  key: id, highlight: id === viewerPlayerId,
                  sort: [i + 1, p?.displayName ?? "", r.held, r.tied, r.set, r.tracks],
                  cells: [<span key="i" className="num font-semibold">{i > 0 && board[i - 1]![1].held === r.held ? "–" : i + 1}</span>,
                    p ? <PlayerLink key="p" id={p.id} name={p.displayName} slug={p.slug} avatarUrl={p.avatarUrl} /> : "Former player",
                    <span key="h" className={i === 0 && r.held > 0 ? "font-semibold text-accent" : "font-medium"}>{r.held}</span>,
                    <span key="t" className="text-fg-2">{r.tied || "—"}</span>, <span key="s" className="text-fg-2">{r.set}</span>, <span key="d" className="text-fg-2">{r.tracks}</span>],
                };
              })}
              animateRows
            />
          )}
        </Panel>
      )}
    </div>
  );
}
