import { Filters } from "@/components/layout/filters";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { formatDate } from "@/lib/domain/format";
import { parseFilter, playerById, type SearchParams } from "@/lib/view";
import Link from "next/link";

export const metadata = { title: "Milestones" };

export default async function MilestonesPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const { dataset: d } = await loadData();
  const pf = parseFilter(await searchParams, d);
  const snap = buildSnapshot(d, { ...pf.filter, playerId: null });
  const player = playerById(d);
  const list = snap.milestones.filter((m) => (!pf.player || m.playerId === pf.player.id) && (!pf.game || m.gameId === pf.game.id || m.gameId === null));
  return (
    <>
      <PageHeader title="Milestones" description="Calculated from results; recalculated whenever a result is corrected">
        <Filters d={d} show={["range", "game", "player"]} />
      </PageHeader>
      <Panel bodyClassName="px-4 pb-2 pt-1">
        {list.length === 0 ? <EmptyState title="No milestones in this selection" /> : (
          <DataTable columns={[{ label: "Date", sortable: true }, { label: "Player", sortable: true }, { label: "Milestone" }, { label: "Game", hideBelow: "md" }]}
            rows={list.map((m) => ({
              key: m.key, sort: [m.at, player(m.playerId)?.displayName ?? "", m.label, null],
              cells: [<span key="d" className="num text-fg-2">{formatDate(m.at, viewer.settings.timezone)}</span>,
                <Link key="p" href={`/players/${player(m.playerId)?.slug}`} className="hover:text-accent">{player(m.playerId)?.displayName}</Link>,
                m.resultId ? <Link key="m" href={`/results/${m.resultId}`} className="hover:text-accent">{m.label}</Link> : <span key="m">{m.label}</span>,
                <span key="g" className="text-fg-2">{m.gameId ? snap.names.game(m.gameId) : "—"}</span>],
            }))} />
        )}
      </Panel>
    </>
  );
}
