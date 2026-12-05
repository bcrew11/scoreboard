import { Filters } from "@/components/layout/filters";
import { ActivityFeed } from "@/components/stats/activity-feed";
import { LinkTabs } from "@/components/ui/tabs";
import { PageHeader, Panel } from "@/components/ui/panel";
import { buildActivity } from "@/lib/activity-feed";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { one, parseFilter, playerById, type SearchParams } from "@/lib/view";

export const metadata = { title: "Activity" };

const TYPES = [
  { value: "all", label: "All" }, { value: "result", label: "Results" }, { value: "record", label: "Records" }, { value: "rank_change", label: "Standings" },
  { value: "milestone", label: "Milestones" }, { value: "tournament", label: "Tournaments" }, { value: "correction", label: "Corrections" },
];

export default async function ActivityPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const { dataset: d, raw, tournaments } = await loadData();
  const pf = parseFilter(sp, d);
  const snap = buildSnapshot(d, { ...pf.filter, playerId: null });
  const type = one(sp.type) ?? "all";
  const player = playerById(d);
  const items = buildActivity(d, snap, raw.activityEvents, tournaments)
    .filter((i) => (type === "all" || i.type === type) && (!pf.player || i.playerIds.includes(pf.player.id)) && (!pf.game || i.gameId === pf.game.id || (i.gameId === null && i.type !== "result"))
      && (pf.filter.from == null || i.at >= pf.filter.from) && (pf.filter.to == null || i.at < pf.filter.to));
  const base = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" && k !== "type" ? [[k, v]] : [])));
  const limit = Number(one(sp.limit) ?? 100);
  return (
    <>
      <PageHeader title="Activity"><Filters d={d} show={["range", "game", "player"]} /></PageHeader>
      <div className="mb-4"><LinkTabs param="type" tabs={TYPES.map((t) => ({ ...t, href: `/activity?${new URLSearchParams([...base, ["type", t.value]]).toString()}` }))} /></div>
      <Panel>
        <ActivityFeed items={items} limit={limit} slugOf={(id) => player(id)?.slug} gameSlug={(id) => d.games.find((g) => g.id === id)?.slug} timeZone={viewer.settings.timezone} />
        {items.length > limit && <a href={`/activity?${new URLSearchParams([...base, ["type", type], ["limit", String(limit + 100)]]).toString()}`} className="mt-3 inline-block text-[13px] text-fg-2 hover:text-fg">Show more</a>}
      </Panel>
    </>
  );
}
