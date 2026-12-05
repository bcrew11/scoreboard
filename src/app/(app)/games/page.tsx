import Link from "next/link";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { formatDate, formatNumber } from "@/lib/domain/format";
import { ratingLeaderboard } from "@/lib/domain/standings";
import { playerById } from "@/lib/view";

export const metadata = { title: "Games" };

export default async function GamesPage() {
  const viewer = await requireViewer();
  const { dataset: d } = await loadData();
  const snap = buildSnapshot(d);
  const player = playerById(d);
  const games = d.games.filter((g) => !g.archived);
  return (
    <>
      <PageHeader title="Games" />
      {games.length === 0 ? <Panel><EmptyState title="No games">An administrator can add games in Administration.</EmptyState></Panel> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {games.map((g) => {
            const cs = snap.allContests.filter((c) => c.gameId === g.id);
            const cats = d.categories.filter((c) => c.gameId === g.id && !c.archived);
            const leader = ratingLeaderboard(snap.careerRatings, `game:${g.id}`)[0];
            const last = cs[cs.length - 1];
            return (
              <Link key={g.id} href={`/games/${g.slug}`} className="group rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-medium group-hover:text-accent">{g.name}</h2>
                  {!g.includeInOverall && <span className="text-[11px] text-fg-3">Not in championship</span>}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-3">
                  <div><div className="label">Results</div><div className="num mt-0.5 text-xl font-semibold">{formatNumber(cs.length)}</div></div>
                  <div><div className="label">Categories</div><div className="num mt-0.5 text-xl font-semibold">{cats.length}</div></div>
                  <div className="min-w-0"><div className="label">Top rating</div><div className="mt-0.5 truncate text-sm">{leader && !leader.provisional ? `${player(leader.playerId)?.displayName} ${Math.round(leader.rating)}` : "—"}</div></div>
                </div>
                <p className="mt-3 text-xs text-fg-3">{last ? `Last played ${formatDate(last.playedAt, viewer.settings.timezone)}` : "No results yet"}</p>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
