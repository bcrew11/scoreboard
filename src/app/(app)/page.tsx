import { requestNow } from "@/lib/time";
import Link from "next/link";
import { ProgressionChart } from "@/components/charts/charts";
import { Filters } from "@/components/layout/filters";
import { ActivityFeed } from "@/components/stats/activity-feed";
import { ResultList } from "@/components/stats/result-list";
import { StandingsTable } from "@/components/stats/standings-table";
import { FormDots, PlayerLink } from "@/components/ui/bits";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { Stat } from "@/components/ui/stat";
import { buildActivity } from "@/lib/activity-feed";
import { busiestPool, ratingSeries } from "@/lib/chart-data";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot, filterContests, rankMovement } from "@/lib/domain/engine";
import { formatDate, formatNumber } from "@/lib/domain/format";
import { currentSeason } from "@/lib/domain/seasons";
import { playerStats } from "@/lib/domain/stats";
import { parseFilter, playerById, poolGameId, recordScope, recordTitle, recordValue, type SearchParams } from "@/lib/view";

export const metadata = { title: "Overview" };

export default async function Overview({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const { dataset: d, raw, tournaments } = await loadData();
  const pf = parseFilter(await searchParams, d);
  const snap = buildSnapshot(d, pf.filter);
  const tz = viewer.settings.timezone;
  const player = playerById(d);
  const contests = pf.player ? filterContests(snap.contests, { playerId: pf.player.id }) : snap.contests;
  const season = currentSeason(d.seasons);
  const seasonSnap = season ? buildSnapshot(d, { ...pf.filter, from: null, to: null, seasonId: season.id }) : null;
  const movement = rankMovement(d, requestNow() - 7 * 86_400_000, pf.filter);
  const activePlayers = d.players.filter((p) => !p.archived);

  if (d.results.filter((r) => r.status === "official").length === 0) {
    return (
      <>
        <PageHeader title="Overview" />
        <Panel><EmptyState title="No results recorded yet">Use Add result to record the first contest. Standings, ratings and records are calculated from results as they are entered.</EmptyState></Panel>
      </>
    );
  }

  // Highest rating over the window's pools (non-provisional first).
  let top: { pool: string; playerId: string; rating: number } | null = null;
  for (const [pool, m] of snap.careerRatings.pools) {
    if (pf.game && poolGameId(pool, d) !== pf.game.id) continue;
    for (const r of m.values()) if (!r.provisional && (!top || r.rating > top.rating)) top = { pool, playerId: r.playerId, rating: r.rating };
  }
  const streaks = activePlayers
    .map((p) => ({ p, s: playerStats(filterContests(snap.allContests, { gameId: pf.game?.id, categoryId: pf.category?.id }), p.id) }))
    .filter((x) => x.s.currentStreak?.type === "win" && x.s.currentStreak.length >= 2)
    .sort((a, b) => b.s.currentStreak!.length - a.s.currentStreak!.length);
  const pool = busiestPool(snap.careerRatings.events, pf.game?.id, (p) => poolGameId(p, d));
  const poolPlayers = pool ? [...(snap.careerRatings.pools.get(pool)?.values() ?? [])].sort((a, b) => b.rating - a.rating).map((r) => r.playerId) : [];
  const recentRecords = snap.records.records
    .filter((r) => r.type === "category_best" || r.type === "longest_win_streak" || r.type === "largest_margin")
    .sort((a, b) => b.current.establishedAt - a.current.establishedAt).slice(0, 6);
  const activity = buildActivity(d, snap, raw.activityEvents, tournaments).filter((a) => a.type === "rank_change").slice(0, 6);
  const activeTournaments = tournaments.filter((t) => t.tournament.status === "active" || t.tournament.status === "draft").slice(0, 4);
  const gameSlug = (id: string) => d.games.find((g) => g.id === id)?.slug;
  const slugOf = (id: string) => player(id)?.slug;

  return (
    <>
      <PageHeader title="Overview" description={pf.allTime ? undefined : pf.label}>
        <Filters d={d} />
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-x-4 gap-y-5 rounded-lg border border-line bg-surface p-4 md:grid-cols-5 md:p-5">
        <Stat label="Contests" value={contests.filter((c) => c.kind === "versus").length} size="lg" sub={pf.label} />
        <Stat label="Solo attempts" value={contests.filter((c) => c.kind === "solo").length} sub={pf.label} />
        <Stat label="Highest rating" value={top?.rating ?? null} kind="rating" accent sub={top ? `${player(top.playerId)?.displayName} · ${snap.names.pool(top.pool)} · career` : "No established ratings"} />
        <Stat label="Longest active streak" value={streaks[0]?.s.currentStreak?.length ?? null} sub={streaks[0] ? `${streaks[0].p.displayName} · wins` : "No active streak"} />
        <Stat label="House records" value={snap.records.records.filter((r) => r.type === "category_best").length} sub="Category bests" />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-7" title="Overall standings" note={pf.label} action={<Link href="/standings" className="text-xs text-fg-2 hover:text-fg">Full standings</Link>} bodyClassName="px-4 pb-2 pt-1">
          <StandingsTable rows={snap.standings} d={d} movement={movement} compact highlight={viewer.playerId} />
        </Panel>
        <Panel className="lg:col-span-5" title="Season standings" note={season?.name ?? undefined} bodyClassName="px-4 pb-2 pt-1">
          {seasonSnap ? <StandingsTable rows={seasonSnap.standings} d={d} compact highlight={viewer.playerId} /> : <EmptyState title="No season configured">An administrator can create a season in Administration → Seasons.</EmptyState>}
        </Panel>

        <Panel className="lg:col-span-8" title="Rating progression" note={pool ? `${snap.names.pool(pool)} · career` : undefined}>
          {pool ? (
            <ProgressionChart
              data={ratingSeries(snap.careerRatings.events, pool, poolPlayers)}
              series={poolPlayers.map((id, i) => ({ key: id, label: player(id)?.displayName ?? "?", role: id === viewer.playerId || (!viewer.playerId && i === 0) ? "primary" : "muted" }))}
              baseline={1500}
            />
          ) : <EmptyState title="No rated contests">Ratings begin with head-to-head and multiplayer results.</EmptyState>}
        </Panel>
        <Panel className="lg:col-span-4" title="Active streaks" note="Consecutive wins">
          {streaks.length ? (
            <ul className="flex flex-col gap-3">
              {streaks.slice(0, 6).map(({ p, s }) => (
                <li key={p.id} className="flex items-center justify-between gap-3 text-[13px]">
                  <PlayerLink id={p.id} name={p.displayName} slug={p.slug} avatarUrl={p.avatarUrl} />
                  <span className="flex items-center gap-3"><FormDots outcomes={s.recentForm} className="hidden sm:inline-flex" /><span className="num w-6 text-right font-semibold">{s.currentStreak!.length}</span></span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No active streaks">Streaks of two or more wins appear here.</EmptyState>}
        </Panel>

        <Panel className="lg:col-span-6" title="Recent results" action={<Link href="/activity" className="text-xs text-fg-2 hover:text-fg">Activity</Link>}>
          <ResultList contests={contests} names={snap.names} timeZone={tz} limit={8} highlightPlayer={pf.player?.id ?? null} />
        </Panel>
        <Panel className="lg:col-span-6" title="Recent house records" action={<Link href="/records" className="text-xs text-fg-2 hover:text-fg">Records</Link>}>
          {recentRecords.length ? (
            <ul className="divide-y divide-line/70">
              {recentRecords.map((r) => (
                <li key={r.key} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-[13px]">{recordTitle(r, snap.names)} <span className="text-fg-3">· {recordScope(r, snap.names)}</span></div>
                    <div className="truncate text-xs text-fg-3">{r.current.holders.map((h) => player(h.playerId)?.displayName).join(", ")} · {formatDate(r.current.establishedAt, tz)}</div>
                  </div>
                  <span className="num shrink-0 text-lg font-semibold text-accent">{recordValue(r, r.current.value, d)}</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No records yet" />}
        </Panel>

        <Panel className="lg:col-span-4" title="Tournaments" action={<Link href="/tournaments" className="text-xs text-fg-2 hover:text-fg">All</Link>}>
          {activeTournaments.length ? (
            <ul className="flex flex-col gap-2 text-[13px]">
              {activeTournaments.map((t) => (
                <li key={t.tournament.id} className="flex justify-between gap-2">
                  <Link href={`/tournaments/${t.tournament.id}`} className="truncate hover:text-accent">{t.tournament.name}</Link>
                  <span className="text-fg-3">{t.tournament.status === "draft" ? "Not started" : `${[...t.resolved.values()].filter((m) => m.status === "complete").length} matches played`}</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No active tournaments" />}
        </Panel>
        <Panel className="lg:col-span-4" title="Recent milestones" action={<Link href="/milestones" className="text-xs text-fg-2 hover:text-fg">All</Link>}>
          {snap.milestones.length ? (
            <ul className="flex flex-col gap-2.5 text-[13px]">
              {snap.milestones.slice(0, 6).map((m) => (
                <li key={m.key} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate"><span className="text-fg">{player(m.playerId)?.displayName}</span> <span className="text-fg-2">· {m.label}</span></span>
                  <span className="shrink-0 text-xs text-fg-3">{formatDate(m.at, tz)}</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No milestones yet" />}
        </Panel>
        <Panel className="lg:col-span-4" title="Changes in standings">
          <ActivityFeed items={activity} slugOf={slugOf} gameSlug={gameSlug} timeZone={tz} limit={6} />
        </Panel>
      </div>
      <p className="mt-4 text-xs text-fg-3">
        Ratings are continuous career ratings. Standings, records and counts use {pf.allTime ? "all results" : `results from ${pf.label.toLowerCase()}`}. {formatNumber(snap.allContests.length)} official results in total.
      </p>
    </>
  );
}

