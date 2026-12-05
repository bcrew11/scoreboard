import { ProgressionChart } from "@/components/charts/charts";
import { Filters } from "@/components/layout/filters";
import { PlayerLink } from "@/components/ui/bits";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { ratingSeries } from "@/lib/chart-data";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { formatSigned } from "@/lib/domain/format";
import { one, parseFilter, playerById, poolGameId, type SearchParams } from "@/lib/view";

export const metadata = { title: "Ratings" };

export default async function RatingsPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const { dataset: d } = await loadData();
  const pf = parseFilter(sp, d);
  const snap = buildSnapshot(d, pf.filter);
  const player = playerById(d);
  const pools = [...snap.careerRatings.pools.keys()].filter((p) => !pf.game || poolGameId(p, d) === pf.game.id)
    .sort((a, b) => snap.names.pool(a).localeCompare(snap.names.pool(b)));
  const pool = pools.includes(one(sp.pool) ?? "") ? one(sp.pool)! : pools[0];
  const windowStart = pf.filter.from ?? (pf.season ? Date.parse(pf.season.startsAt) : null);
  const board = pool ? [...snap.careerRatings.pools.get(pool)!.values()].sort((a, b) => Number(a.provisional) - Number(b.provisional) || b.rating - a.rating) : [];
  const change = (pid: string) => snap.careerRatings.events.filter((e) => e.pool === pool && e.playerId === pid && (windowStart == null || e.playedAt >= windowStart)).reduce((s, e) => s + e.delta, 0);
  const lastChange = (pid: string) => [...snap.careerRatings.events].reverse().find((e) => e.pool === pool && e.playerId === pid)?.delta ?? null;

  return (
    <>
      <PageHeader title="Ratings" description="Game-specific Elo ratings, continuous across seasons">
        <div className="flex flex-wrap items-center gap-2">
          <Filters d={d} show={["range", "game"]} />
          {pools.length > 0 && (
            <form className="flex gap-1">
              {Object.entries(sp).filter(([k, v]) => k !== "pool" && typeof v === "string").map(([k, v]) => <input key={k} type="hidden" name={k} value={v as string} />)}
              <select name="pool" defaultValue={pool} aria-label="Rating pool" className="h-8 rounded-md border border-line bg-surface px-2.5 text-[13px]">{pools.map((p) => <option key={p} value={p}>{snap.names.pool(p)}</option>)}</select>
              <button className="h-8 rounded-md border border-line px-2.5 text-[13px] text-fg-2 hover:text-fg">Show</button>
            </form>
          )}
        </div>
      </PageHeader>
      {!pool ? <Panel><EmptyState title="No ratings yet">Ratings are calculated from head-to-head, multiplayer and team results.</EmptyState></Panel> : (
        <div className="grid gap-4 xl:grid-cols-12">
          <Panel className="xl:col-span-7" title={snap.names.pool(pool)} note="Career ratings" bodyClassName="px-4 pb-2 pt-1">
            <DataTable
              columns={[{ label: "#", width: "2.5rem" }, { label: "Player" }, { label: "Rating", align: "right", sortable: true }, { label: "Peak", align: "right", sortable: true, hideBelow: "sm" },
                { label: pf.allTime ? "Last" : pf.label, align: "right", sortable: true, title: "Rating change" }, { label: "Contests", align: "right", sortable: true }, { label: "Status", align: "right", hideBelow: "md" }]}
              rows={board.map((r, i) => {
                const p = player(r.playerId);
                const delta = pf.allTime ? lastChange(r.playerId) : change(r.playerId);
                return {
                  key: r.playerId, highlight: r.playerId === viewer.playerId, muted: r.provisional,
                  sort: [i + 1, p?.displayName ?? "", r.rating, r.peak, delta, r.contests, null],
                  cells: [<span key="i" className="num font-semibold">{r.provisional ? "–" : i + 1}</span>,
                    p ? <PlayerLink key="p" id={p.id} name={p.displayName} slug={p.slug} avatarUrl={p.avatarUrl} /> : "Former player",
                    <span key="r" className={i === 0 && !r.provisional ? "font-semibold text-accent" : "font-medium"}>{Math.round(r.rating)}</span>,
                    <span key="k" className="text-fg-2">{r.peak ? Math.round(r.peak) : "—"}</span>,
                    <span key="d" className="text-fg-2">{formatSigned(delta, 1)}</span>,
                    <span key="c" className="text-fg-2">{r.contests}</span>,
                    <span key="s" className="text-xs text-fg-3">{r.provisional ? "Provisional" : "Established"}</span>],
                };
              })}
              animateRows
            />
          </Panel>
          <Panel className="xl:col-span-5" title="Progression">
            <ProgressionChart data={ratingSeries(snap.careerRatings.events, pool, board.map((r) => r.playerId))}
              series={board.map((r, i) => ({ key: r.playerId, label: player(r.playerId)?.displayName ?? "?", role: r.playerId === viewer.playerId || (!viewer.playerId && i === 0) ? "primary" : "muted" }))} baseline={1500} height={280} />
          </Panel>
          <Panel className="xl:col-span-12" title="How ratings work">
            <div className="grid gap-4 text-[13px] leading-relaxed text-fg-2 md:grid-cols-3">
              <div>
                <p className="mb-1 font-medium text-fg">Head-to-head</p>
                <p>Standard Elo. Everyone starts at 1500. The expected score against an opponent is 1 ÷ (1 + 10^((their rating − yours) ÷ 400)). After a contest your rating moves by K × (actual − expected), where actual is 1 for a win, ½ for a draw and 0 for a loss. K defaults to 32 and is configurable per category.</p>
              </div>
              <div>
                <p className="mb-1 font-medium text-fg">Multiplayer and teams</p>
                <p>Each player is compared with every other player in the result, using ratings from before the contest, and the summed adjustment is divided by (players − 1). With two players this is exactly standard Elo, larger lobbies cannot swing ratings further than K, and the order of processing makes no difference. Tied placements count as half results. Teams use the average of their members&apos; ratings and every member receives the team&apos;s change.</p>
              </div>
              <div>
                <p className="mb-1 font-medium text-fg">Scope and corrections</p>
                <p>Ratings are kept separately per game, or per category where categories are not comparable (for example each Wii Sports sport). A rating is provisional until the category&apos;s minimum number of contests. Time trials and high scores are ranked on leaderboards instead of Elo. When a result is edited, voided or entered late, all ratings are replayed in played-at order, so the outcome is always deterministic. A Grand Prix whose individual races are linked to it is not rated a second time.</p>
              </div>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
