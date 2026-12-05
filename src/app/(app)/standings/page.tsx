import { requestNow } from "@/lib/time";
import { Filters } from "@/components/layout/filters";
import { StandingsTable } from "@/components/stats/standings-table";
import { PageHeader, Panel } from "@/components/ui/panel";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot, rankMovement } from "@/lib/domain/engine";
import { formatNumber } from "@/lib/domain/format";
import { parseFilter, playerById, type SearchParams } from "@/lib/view";

export const metadata = { title: "Standings" };

export default async function StandingsPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const { dataset: d } = await loadData();
  const pf = parseFilter(await searchParams, d);
  const snap = buildSnapshot(d, { ...pf.filter, gameId: null, categoryId: null });
  const movement = rankMovement(d, requestNow() - 7 * 86_400_000, { ...pf.filter, gameId: null, categoryId: null });
  const cfg = d.championship!;
  const player = playerById(d);
  const leader = snap.standings.find((r) => r.rank === 1);
  return (
    <>
      <PageHeader title="Standings" description={`Championship standings · ${pf.label}`}>
        <Filters d={d} show={["range"]} />
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Panel title="Championship" note="Normalized performance index, 0–100" bodyClassName="px-4 pb-2 pt-1">
          <StandingsTable rows={snap.standings} d={d} movement={movement} highlight={viewer.playerId} />
        </Panel>
        <div className="flex flex-col gap-4">
          {leader && (
            <Panel title="Contribution by game" note={player(leader.playerId)?.displayName}>
              <ul className="flex flex-col gap-2 text-[13px]">
                {leader.contributions.map((c) => (
                  <li key={c.gameId} className="flex justify-between"><span className="text-fg-2">{snap.names.game(c.gameId)}</span><span className="num">{formatNumber(c.score, 1)} <span className="text-fg-3">× {c.weight}</span></span></li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="Methodology">
            <div className="flex flex-col gap-3 text-[13px] leading-relaxed text-fg-2">
              <p>Each game produces a score from 0 to 100 per player, and the championship score is the weighted average of those game scores.</p>
              <p><span className="text-fg">Competitive games</span>: the average Elo expected score against every other eligible player in that game&apos;s rating pool, × 100. 50 means level with the field.</p>
              <p><span className="text-fg">Individual performance games</span> (times, high scores): on each track or category, 100 × (n − rank) ÷ (n − 1) among players with an entry, averaged over the categories the player has entered.</p>
              <p>A game counts for a player after <span className="num text-fg">{cfg.minContestsPerGame}</span> contests or attempts. A player is ranked after <span className="num text-fg">{cfg.minGames}</span> eligible game{cfg.minGames === 1 ? "" : "s"}; missing games are never counted as losses. Games are weighted {Object.keys(cfg.weights ?? {}).length ? "as configured by an administrator" : "equally"}, so games with many categories do not dominate.</p>
              <p>Ties are broken by more eligible games, then more contests.</p>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
