import Link from "next/link";
import { notFound } from "next/navigation";
import { BarList, Columns } from "@/components/charts/bars";
import { ProgressionChart } from "@/components/charts/charts";
import { Filters } from "@/components/layout/filters";
import { ResultList } from "@/components/stats/result-list";
import { Avatar, Badge, FormDots } from "@/components/ui/bits";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { Stat } from "@/components/ui/stat";
import { ratingSeries, weeklyCounts } from "@/lib/chart-data";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot, filterContests } from "@/lib/domain/engine";
import { formatDate, formatNumber, formatPct, formatRecord, formatTime, ordinal } from "@/lib/domain/format";
import { headToHead, playerStats } from "@/lib/domain/stats";
import { one, parseFilter, poolGameId, recordScope, recordTitle, recordValue, type SearchParams } from "@/lib/view";

export default async function PlayerPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const { slug } = await params;
  const sp = await searchParams;
  const { dataset: d, tournaments } = await loadData();
  const p = d.players.find((x) => x.slug === slug);
  if (!p) notFound();
  const pf = parseFilter({ ...sp, player: undefined }, d);
  const snap = buildSnapshot(d, pf.filter);
  const tz = viewer.settings.timezone;
  const mine = filterContests(snap.contests, { playerId: p.id });
  const s = playerStats(mine, p.id);
  const standing = snap.standings.find((r) => r.playerId === p.id);

  // Per-game breakdown
  const gameIds = [...new Set(mine.map((c) => c.gameId))];
  const perGame = gameIds.map((g) => ({ g, s: playerStats(mine.filter((c) => c.gameId === g), p.id), n: mine.filter((c) => c.gameId === g).length }))
    .sort((a, b) => b.n - a.n);
  const mostPlayed = perGame[0];
  const best = standing?.contributions.slice().sort((a, b) => b.score - a.score)[0];

  // Ratings (career) for this player
  const pools = [...snap.careerRatings.pools.entries()].flatMap(([pool, m]) => (m.has(p.id) ? [{ pool, r: m.get(p.id)! }] : []))
    .filter((x) => !pf.game || poolGameId(x.pool, d) === pf.game.id);
  const chartPool = one(sp.pool) && pools.some((x) => x.pool === one(sp.pool)) ? one(sp.pool)! : pools.sort((a, b) => b.r.contests - a.r.contests)[0]?.pool;
  const poolRanks = (pool: string) => [...snap.careerRatings.pools.get(pool)!.values()].sort((a, b) => b.rating - a.rating).findIndex((x) => x.playerId === p.id) + 1;

  // Opponents
  const opponents = d.players.filter((o) => o.id !== p.id).map((o) => ({ o, h: headToHead(mine, p.id, o.id) })).filter((x) => x.h.meetings > 0)
    .sort((a, b) => b.h.meetings - a.h.meetings);
  const separateCats = [...new Set(mine.filter((c) => c.rules.countsInHeadToHead === false).map((c) => c.categoryId))];
  const separate = separateCats.map((catId) => {
    const cs = mine.filter((c) => c.categoryId === catId);
    return { catId, rows: d.players.filter((o) => o.id !== p.id).map((o) => ({ o, h: headToHead(cs, p.id, o.id, { allHeadToHead: true }) })).filter((x) => x.h.meetings > 0) };
  }).filter((x) => x.rows.length);
  const pbs = snap.records.personalBests.filter((b) => b.playerId === p.id);
  const held = snap.records.records.filter((r) => r.current.holders.some((h) => h.playerId === p.id));
  const milestones = snap.milestones.filter((m) => m.playerId === p.id);
  const myTournaments = tournaments.filter((t) => [...t.seeds.values()].includes(p.id));
  const dist = Object.entries(s.placementDistribution).map(([k, v]) => ({ key: k, label: ordinal(Number(k)), value: v, highlight: k === "1" }));
  const seasonRows = d.seasons.map((season) => ({ season, row: buildSnapshot(d, { seasonId: season.id }).standings.find((r) => r.playerId === p.id) })).filter((x) => x.row && x.row.totalContests > 0);

  return (
    <>
      <PageHeader title={p.displayName} description={<span>Joined {formatDate(p.joinedAt, tz)}{p.archived && " · Archived"}{!pf.allTime && ` · ${pf.label}`}</span>}
        actions={<Link href={`/head-to-head?a=${p.slug}`} className="text-[13px] text-fg-2 hover:text-fg">Compare</Link>}>
        <Filters d={d} show={["range", "game", "category"]} />
      </PageHeader>

      <div className="mb-4 flex flex-col gap-5 rounded-lg border border-line bg-surface p-4 md:flex-row md:items-center md:p-5">
        <Avatar name={p.displayName} url={p.avatarUrl} size={72} />
        <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4 lg:grid-cols-7">
          <Stat label="Overall rank" text={standing?.rank ? `#${standing.rank}` : "—"} size="lg" accent={standing?.rank === 1} sub={standing?.reason ?? undefined} />
          <Stat label="Championship" value={standing?.score ?? null} decimals={1} sub="0–100 index" />
          <Stat label="Record" text={<span className="num">{formatRecord(s.wins, s.losses, s.draws, true)}</span>} sub="W–L–D, two-sided contests" />
          <Stat label="Win %" value={s.winPct} kind="pct" />
          <Stat label="Contests" value={s.contests} sub={`${s.attempts} solo attempts`} />
          <Stat label="Current streak" text={s.currentStreak ? `${s.currentStreak.type === "win" ? "W" : s.currentStreak.type === "loss" ? "L" : "D"}${s.currentStreak.length}` : "—"} sub={<FormDots outcomes={s.recentForm} />} />
          <Stat label="Longest win streak" value={s.longestWinStreak || null} />
        </div>
      </div>

      {mine.length === 0 ? <Panel><EmptyState title="No results in this selection">Change the filters, or record a result.</EmptyState></Panel> : (
        <div className="grid gap-4 lg:grid-cols-12">
          <Panel className="lg:col-span-8" title="Rating progression" note={chartPool ? `${snap.names.pool(chartPool)} · career` : undefined}
            action={pools.length > 1 ? (
              <form className="flex items-center gap-1">
                {Object.entries(sp).filter(([k]) => k !== "pool").map(([k, v]) => <input key={k} type="hidden" name={k} value={String(v)} />)}
                <select name="pool" defaultValue={chartPool} className="h-7 rounded border border-line bg-bg-2 px-2 text-xs">{pools.map((x) => <option key={x.pool} value={x.pool}>{snap.names.pool(x.pool)}</option>)}</select>
                <button className="h-7 rounded border border-line px-2 text-xs text-fg-2 hover:text-fg">Show</button>
              </form>
            ) : undefined}>
            {chartPool ? <ProgressionChart data={ratingSeries(snap.careerRatings.events, chartPool, [p.id])} series={[{ key: p.id, label: p.displayName, role: "primary" }]} baseline={1500} /> : <EmptyState title="No rated contests" />}
          </Panel>
          <Panel className="lg:col-span-4" title="Summary">
            <dl className="grid grid-cols-2 gap-y-3 text-[13px]">
              <dt className="text-fg-2">Most played</dt><dd className="text-right">{mostPlayed ? snap.names.game(mostPlayed.g) : "—"}</dd>
              <dt className="text-fg-2">Best game</dt><dd className="text-right">{best ? `${snap.names.game(best.gameId)} (${formatNumber(best.score, 1)})` : "—"}</dd>
              <dt className="text-fg-2">First places</dt><dd className="num text-right">{s.placementContests ? `${s.firsts} · ${formatPct(s.firstPct, 0)}` : "—"}</dd>
              <dt className="text-fg-2">Podiums</dt><dd className="num text-right">{s.placementContests ? `${s.podiums} · ${formatPct(s.podiumPct, 0)}` : "—"}</dd>
              <dt className="text-fg-2">Average placement</dt><dd className="num text-right">{formatNumber(s.avgPlacement, 2)}</dd>
              <dt className="text-fg-2">Pairwise</dt><dd className="num text-right">{formatRecord(s.pairwiseWins, s.pairwiseLosses, s.pairwiseDraws)}</dd>
              <dt className="text-fg-2">Avg points for</dt><dd className="num text-right">{formatNumber(s.avgPointsFor, 1)}</dd>
              <dt className="text-fg-2">Avg points against</dt><dd className="num text-right">{formatNumber(s.avgPointsAgainst, 1)}</dd>
              <dt className="text-fg-2">Average margin</dt><dd className="num text-right">{s.avgMargin == null ? "—" : (s.avgMargin > 0 ? "+" : "") + formatNumber(s.avgMargin, 1)}</dd>
              <dt className="text-fg-2">Largest victory</dt><dd className="num text-right">{s.largestVictory ? <Link href={`/results/${s.largestVictory.resultId}`} className="hover:text-accent">+{formatNumber(s.largestVictory.margin)}</Link> : "—"}</dd>
            </dl>
          </Panel>

          <Panel className="lg:col-span-6" title="Ratings" note="Career, by game or category" bodyClassName="px-4 pb-2 pt-1">
            {pools.length ? <DataTable dense columns={[{ label: "Pool" }, { label: "Rating", align: "right", sortable: true }, { label: "Peak", align: "right", hideBelow: "sm" }, { label: "Rank", align: "right" }, { label: "Contests", align: "right", sortable: true }]}
              rows={pools.map(({ pool, r }) => ({ key: pool, sort: [snap.names.pool(pool), r.rating, r.peak, poolRanks(pool), r.contests], cells: [
                <span key="p">{snap.names.pool(pool)}</span>, <span key="r" className="font-medium">{Math.round(r.rating)}{r.provisional && <span className="ml-1 text-[10px] text-fg-3">P</span>}</span>,
                <span key="k" className="text-fg-2">{r.peak ? Math.round(r.peak) : "—"}</span>, <span key="rk" className="text-fg-2">{ordinal(poolRanks(pool))}</span>, <span key="c" className="text-fg-2">{r.contests}</span>] }))} /> : <EmptyState title="No ratings" />}
          </Panel>
          <Panel className="lg:col-span-6" title="Win percentage by game" note="Two-sided contests; first-place rate for placement games">
            <BarList rows={perGame.map(({ g, s: gs }) => {
              const v = gs.twoSided ? gs.winPct : gs.firstPct;
              return { key: g, label: snap.names.game(g), value: v, display: formatPct(v, 0), sub: gs.twoSided ? `${gs.twoSided}` : gs.placementContests ? `${gs.placementContests}` : undefined, highlight: g === best?.gameId };
            })} max={1} />
          </Panel>

          <Panel className="lg:col-span-7" title="Results by opponent" bodyClassName="px-4 pb-2 pt-1">
            {opponents.length ? <DataTable dense columns={[{ label: "Opponent" }, { label: "Meetings", align: "right", sortable: true }, { label: "Direct W–L–D", align: "right" }, { label: "Win %", align: "right", sortable: true }, { label: "Pairwise", align: "right", hideBelow: "sm" }, { label: "Last 5", align: "right", hideBelow: "md" }]}
              rows={opponents.map(({ o, h }) => ({ key: o.id, href: `/head-to-head?a=${p.slug}&b=${o.slug}`, sort: [o.displayName, h.meetings, null, h.direct.winPctA, null, null], cells: [
                <span key="n">{o.displayName}</span>, <span key="m">{h.meetings}</span>, <span key="d">{formatRecord(h.direct.wins, h.direct.losses, h.direct.draws, true)}</span>,
                <span key="w">{formatPct(h.direct.winPctA, 0)}</span>, <span key="p" className="text-fg-2">{formatRecord(h.pairwise.wins, h.pairwise.losses, h.pairwise.draws)}</span>, <FormDots key="f" outcomes={h.lastFive} />] }))} /> : <EmptyState title="No opponents yet" />}
          </Panel>
          {separate.map(({ catId, rows }) => (
            <Panel key={catId} className="lg:col-span-12" title={`${snap.names.category(catId)} by opponent`} note="Separate from the general head-to-head" bodyClassName="px-4 pb-2 pt-1">
              <DataTable dense columns={[{ label: "Opponent" }, { label: "Races", align: "right", sortable: true }, { label: "W–L", align: "right" }, { label: "Win %", align: "right", sortable: true }, { label: "Streak", align: "right", hideBelow: "sm" }, { label: "Last 5", align: "right", hideBelow: "md" }]}
                rows={rows.map(({ o, h }) => {
                  const n = h.combined.wins + h.combined.losses + h.combined.draws;
                  return {
                    key: o.id, href: `/head-to-head?a=${p.slug}&b=${o.slug}`, sort: [o.displayName, h.meetings, null, n ? h.combined.wins / n : null, null, null],
                    cells: [<span key="n">{o.displayName}</span>, <span key="m">{h.meetings}</span>, <span key="r">{formatRecord(h.combined.wins, h.combined.losses, h.combined.draws)}</span>,
                      <span key="p">{formatPct(n ? h.combined.wins / n : null, 0)}</span>,
                      <span key="s" className="text-fg-2">{h.currentStreak ? `${h.currentStreak.type[0]!.toUpperCase()}${h.currentStreak.length}` : "—"}</span>, <FormDots key="f" outcomes={h.lastFive} />],
                  };
                })} />
            </Panel>
          ))}
          <Panel className="lg:col-span-5" title="Activity" note="Results per week, last 16 weeks">
            <Columns rows={weeklyCounts(mine.map((c) => c.playedAt))} />
            {dist.length > 0 && <><div className="label mb-2 mt-5">Placement distribution</div><Columns rows={dist} height={72} /></>}
          </Panel>

          <Panel className="lg:col-span-6" title="Personal bests">
            {pbs.length ? (
              <ul className="divide-y divide-line/70">
                {pbs.map((b) => {
                  const rules = d.results.find((r) => r.categoryId === b.categoryId)?.rules;
                  const f = (v: number) => (b.valueKind === "time" ? formatTime(v) : formatNumber(v, rules?.decimals ?? 0));
                  return (
                    <li key={b.categoryId} className="py-2.5">
                      <div className="flex justify-between gap-3 text-[13px]"><span>{snap.names.game(b.gameId)} · {snap.names.category(b.categoryId)}</span><span className="num font-semibold">{f(b.best)}</span></div>
                      <div className="mt-0.5 text-xs text-fg-3">{b.attempts} attempt{b.attempts === 1 ? "" : "s"} · {b.progression.length - 1} improvement{b.progression.length === 2 ? "" : "s"}{b.progression.length > 1 && ` · from ${f(b.progression[0]!.value)}`} · {formatDate(b.at, tz)}</div>
                    </li>
                  );
                })}
              </ul>
            ) : <EmptyState title="No individual performances" />}
          </Panel>
          <Panel className="lg:col-span-6" title="House records held">
            {held.length ? (
              <ul className="divide-y divide-line/70">
                {held.map((r) => (
                  <li key={r.key} className="flex justify-between gap-3 py-2.5 text-[13px]">
                    <span>{recordTitle(r, snap.names)} <span className="text-fg-3">· {recordScope(r, snap.names)}</span>{r.current.holders.length > 1 && <Badge tone="muted" className="ml-2">Tied</Badge>}</span>
                    <span className="num font-semibold text-accent">{recordValue(r, r.current.value, d)}</span>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No house records held" />}
          </Panel>

          <Panel className="lg:col-span-4" title="Milestones">
            {milestones.length ? <ul className="flex flex-col gap-2 text-[13px]">{milestones.slice(0, 12).map((m) => <li key={m.key} className="flex justify-between gap-2"><span>{m.label}</span><span className="text-xs text-fg-3">{formatDate(m.at, tz)}</span></li>)}</ul> : <EmptyState title="No milestones yet" />}
          </Panel>
          <Panel className="lg:col-span-4" title="Tournaments">
            {myTournaments.length ? <ul className="flex flex-col gap-2 text-[13px]">{myTournaments.map((t) => {
              const place = t.placements.find((x) => x.playerId === p.id)?.place;
              return <li key={t.tournament.id} className="flex justify-between gap-2"><Link href={`/tournaments/${t.tournament.id}`} className="hover:text-accent">{t.tournament.name}</Link><span className="num text-fg-2">{place ? ordinal(place) : t.tournament.status === "complete" ? "—" : "In progress"}</span></li>;
            })}</ul> : <EmptyState title="No tournaments" />}
          </Panel>
          <Panel className="lg:col-span-4" title="Seasons">
            {seasonRows.length ? <ul className="flex flex-col gap-2 text-[13px]">{seasonRows.map(({ season, row }) => <li key={season.id} className="flex justify-between gap-2"><span>{season.name}</span><span className="num text-fg-2">{row!.rank ? ordinal(row!.rank) : "Unranked"} · {formatNumber(row!.score, 1)}</span></li>)}</ul> : <EmptyState title="No season history" />}
          </Panel>

          <Panel className="lg:col-span-12" title="Result history" note={`${mine.length} result${mine.length === 1 ? "" : "s"}`}>
            <ResultList contests={mine} names={snap.names} timeZone={tz} limit={Number(one(sp.limit) ?? 25)} highlightPlayer={p.id} />
            {mine.length > Number(one(sp.limit) ?? 25) && (
              <Link scroll={false} href={`?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string")) as Record<string, string>, limit: String(Number(one(sp.limit) ?? 25) + 50) })}`} className="mt-3 inline-block text-[13px] text-fg-2 hover:text-fg">Show more</Link>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
