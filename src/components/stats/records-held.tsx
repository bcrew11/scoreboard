import type { Dataset, Snapshot } from "@/lib/domain/engine";
import { isSoloFormat } from "@/lib/domain/rules";
import { playerById } from "@/lib/view";
import { PlayerLink } from "../ui/bits";
import { DataTable } from "../ui/data-table";
import { EmptyState } from "../ui/empty";

/** Categories (optionally limited to one game) whose results are individual performances with records. */
export function recordCategoryIds(snap: Snapshot, gameId?: string): Set<string> {
  return new Set(snap.contests
    .filter((x) => x.kind === "solo" && isSoloFormat(x.format) && (!gameId || x.gameId === gameId))
    .map((x) => x.categoryId));
}

export interface RecordsHeldRow { playerId: string; held: number; tied: number; set: number; played: number }

/** Current house records held per player across the given categories, most first. */
export function recordsHeldBoard(snap: Snapshot, categoryIds: Set<string>): RecordsHeldRow[] {
  const rows = new Map<string, RecordsHeldRow>();
  const row = (playerId: string) => {
    let r = rows.get(playerId);
    if (!r) { r = { playerId, held: 0, tied: 0, set: 0, played: 0 }; rows.set(playerId, r); }
    return r;
  };
  for (const rec of snap.records.records) {
    if (rec.type !== "category_best" || !rec.categoryId || !categoryIds.has(rec.categoryId)) continue;
    for (const h of rec.current.holders) { row(h.playerId).held++; if (rec.current.holders.length > 1) row(h.playerId).tied++; }
    for (const e of rec.history) for (const h of e.holders) row(h.playerId).set++;
  }
  for (const pb of snap.records.personalBests) if (categoryIds.has(pb.categoryId)) row(pb.playerId).played++;
  return [...rows.values()].sort((a, b) => b.held - a.held || b.set - a.set || b.played - a.played);
}

export function RecordsHeldTable({ d, board, viewerPlayerId, playedLabel, compact = false }: {
  d: Dataset; board: RecordsHeldRow[]; viewerPlayerId: string | null; playedLabel: string; compact?: boolean;
}) {
  const player = playerById(d);
  if (board.length === 0) return <EmptyState title="No records yet" />;
  return (
    <DataTable
      columns={[{ label: "#", width: "2.5rem" }, { label: "Player" }, { label: "Records held", align: "right", sortable: true },
        { label: "Tied", align: "right", sortable: true, hideBelow: compact ? "lg" : "sm" },
        { label: "Records set", align: "right", sortable: true, title: "Every time this player set or tied a record, including ones since broken" },
        { label: playedLabel, align: "right", sortable: true, hideBelow: compact ? "lg" : "sm" }]}
      rows={board.map((r, i) => {
        const p = player(r.playerId);
        return {
          key: r.playerId, highlight: r.playerId === viewerPlayerId,
          sort: [i + 1, p?.displayName ?? "", r.held, r.tied, r.set, r.played],
          cells: [<span key="i" className="num font-semibold">{i > 0 && board[i - 1]!.held === r.held ? "–" : i + 1}</span>,
            p ? <PlayerLink key="p" id={p.id} name={p.displayName} slug={p.slug} avatarUrl={p.avatarUrl} /> : "Former player",
            <span key="h" className={i === 0 && r.held > 0 ? "font-semibold text-accent" : "font-medium"}>{r.held}</span>,
            <span key="t" className="text-fg-2">{r.tied || "—"}</span>, <span key="s" className="text-fg-2">{r.set}</span>, <span key="d" className="text-fg-2">{r.played}</span>],
        };
      })}
      animateRows
    />
  );
}
