import Link from "next/link";
import { StandingsTable } from "@/components/stats/standings-table";
import { BarList } from "@/components/charts/bars";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { PrintButton } from "@/components/ui/print-button";
import { Stat } from "@/components/ui/stat";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { formatDate, formatNumber, formatPct, formatRecord, formatSigned } from "@/lib/domain/format";
import { currentSeason, inSeason } from "@/lib/domain/seasons";
import { headToHead, playerStats } from "@/lib/domain/stats";
import { one, playerById, type SearchParams } from "@/lib/view";

export const metadata = { title: "Season recap" };

export default async function RecapPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const { dataset: d, tournaments } = await loadData();
  const season = d.seasons.find((s) => s.id === one(sp.season)) ?? currentSeason(d.seasons);
  if (!season) return (<><PageHeader title="Season recap" /><Panel><EmptyState title="No seasons yet">An administrator can create seasons in Administration → Seasons.</EmptyState></Panel></>);
  const snap = buildSnapshot(d, { seasonId: season.id });
  const player = playerById(d);
  const tz = viewer.settings.timezone;
  const versus = snap.contests.filter((c) => c.kind === "versus");
  const ids = [...new Set(snap.contests.flatMap((c) => c.sides.flatMap((s) => s.playerIds)))];
  const stats = ids.map((id) => ({ id, s: playerStats(snap.contests, id) }));
  const MIN = 5;
  const byGame = d.games.map((g) => ({ g, n: snap.contests.filter((c) => c.gameId === g.id).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const mostActive = [...stats].sort((a, b) => b.s.contests + b.s.attempts - (a.s.contests + a.s.attempts))[0];
  const bestPct = stats.filter((x) => x.s.twoSided >= MIN).sort((a, b) => (b.s.winPct ?? 0) - (a.s.winPct ?? 0))[0];
  const longest = [...stats].sort((a, b) => b.s.longestWinStreak - a.s.longestWinStreak)[0];
  let topRating: { pool: string; playerId: string; rating: number } | null = null;
  for (const [pool, m] of snap.windowRatings.pools) for (const r of m.values()) if (!r.provisional && (!topRating || r.rating > topRating.rating)) topRating = { pool, playerId: r.playerId, rating: r.rating };
  const recordsSet = new Map<string, number>();
  for (const r of snap.records.records) for (const h of r.history) for (const x of h.holders) recordsSet.set(x.playerId, (recordsSet.get(x.playerId) ?? 0) + 1);
  const mostRecords = [...recordsSet.entries()].sort((a, b) => b[1] - a[1])[0];
  // Most improved: largest career rating gain in one pool during the season (min. 5 rated contests).
  const gains = new Map<string, { pool: string; gain: number; n: number }>();
  for (const e of snap.careerRatings.events.filter((e) => inSeason(e.playedAt, season))) {
    const k = `${e.playerId}|${e.pool}`;
    const g = gains.get(k) ?? { pool: e.pool, gain: 0, n: 0 };
    g.gain += e.delta; g.n++; gains.set(k, g);
  }
  const improved = [...gains.entries()].filter(([, g]) => g.n >= MIN).sort((a, b) => b[1].gain - a[1].gain)[0];
  const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => ({ a, b, h: headToHead(snap.contests, a, b) }))).filter((x) => x.h.meetings >= MIN);
  const closest = pairs.sort((x, y) => Math.abs(x.h.combined.wins - x.h.combined.losses) / x.h.meetings - Math.abs(y.h.combined.wins - y.h.combined.losses) / y.h.meetings || y.h.meetings - x.h.meetings)[0];
  const swings = [...snap.windowRatings.events].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 5);
  const seasonTournaments = tournaments.filter((t) => t.tournament.completed_at && inSeason(Date.parse(t.tournament.completed_at), season));
  const leader = snap.standings.find((r) => r.rank === 1);
  const champion = season.championPlayerId ?? (season.status === "closed" ? leader?.playerId : null);

  return (
    <>
      <PageHeader title="Season recap" description={`${season.name} · ${formatDate(season.startsAt, tz)} – ${formatDate(Date.parse(season.endsAt) - 1, tz)}${season.status === "open" ? " · in progress" : ""}`}
        actions={<>
          <form className="print:hidden"><select name="season" defaultValue={season.id} aria-label="Season" className="h-9 rounded-md border border-line bg-surface px-3 text-sm">{[...d.seasons].reverse().map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select> <button className="h-9 rounded-md border border-line px-3 text-sm text-fg-2">View</button></form>
          <PrintButton />
        </>} />
      {snap.contests.length === 0 ? <Panel><EmptyState title="No results in this season" /></Panel> : (
        <div className="grid gap-4 lg:grid-cols-12">
          <section className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-lg border border-line bg-surface p-5 md:grid-cols-4 lg:col-span-12">
            <Stat label={champion ? "Season champion" : "Current leader"} text={champion ? player(champion)?.displayName : leader ? player(leader.playerId)?.displayName : "—"} accent size="lg" sub={leader ? `${formatNumber(leader.score, 1)} championship score` : undefined} />
            <Stat label="Competitions" value={snap.contests.length} sub={`${versus.length} contests · ${snap.contests.length - versus.length} attempts`} />
            <Stat label="Most played" text={byGame[0] ? snap.names.game(byGame[0].g.id) : "—"} sub={byGame[0] ? `${byGame[0].n} results` : undefined} size="sm" />
            <Stat label="Most active" text={mostActive ? player(mostActive.id)?.displayName : "—"} sub={mostActive ? `${mostActive.s.contests + mostActive.s.attempts} results` : undefined} size="sm" />
            <Stat label="Highest win %" text={bestPct ? player(bestPct.id)?.displayName : "—"} sub={bestPct ? `${formatPct(bestPct.s.winPct)} · min. ${MIN} contests` : `Min. ${MIN} two-sided contests`} size="sm" />
            <Stat label="Highest rating" text={topRating ? `${player(topRating.playerId)?.displayName} ${Math.round(topRating.rating)}` : "—"} sub={topRating ? `${snap.names.pool(topRating.pool)} · season-only replay` : undefined} size="sm" />
            <Stat label="Longest winning streak" text={longest && longest.s.longestWinStreak ? `${player(longest.id)?.displayName} ${longest.s.longestWinStreak}` : "—"} size="sm" />
            <Stat label="Most records established" text={mostRecords ? `${player(mostRecords[0])?.displayName} ${mostRecords[1]}` : "—"} size="sm" />
            <Stat label="Most improved" text={improved ? `${player(improved[0].split("|")[0]!)?.displayName} ${formatSigned(improved[1].gain, 0)}` : "—"} sub={improved ? `Largest career rating gain in one game · ${snap.names.pool(improved[1].pool)}` : `Min. ${MIN} rated contests`} size="sm" />
            <Stat label="Closest rivalry" text={closest ? `${player(closest.a)?.displayName} v ${player(closest.b)?.displayName}` : "—"} sub={closest ? `${formatRecord(closest.h.combined.wins, closest.h.combined.losses, closest.h.combined.draws)} in ${closest.h.meetings} meetings` : `Min. ${MIN} meetings`} size="sm" />
          </section>
          <Panel className="lg:col-span-7" title="Final standings" note={season.status === "open" ? "Provisional until the season closes" : undefined} bodyClassName="px-4 pb-2 pt-1">
            <StandingsTable rows={snap.standings} d={d} highlight={viewer.playerId} />
          </Panel>
          <Panel className="lg:col-span-5" title="Results by game">
            <BarList rows={byGame.map(({ g, n }, i) => ({ key: g.id, label: g.name, value: n, display: String(n), highlight: i === 0 }))} />
          </Panel>
          <Panel className="lg:col-span-7" title="Player summaries" bodyClassName="px-4 pb-2 pt-1">
            <DataTable dense columns={[{ label: "Player" }, { label: "Results", align: "right", sortable: true }, { label: "W–L–D", align: "right" }, { label: "Win %", align: "right", sortable: true }, { label: "1st", align: "right", sortable: true, hideBelow: "sm" }, { label: "Best streak", align: "right", hideBelow: "sm" }]}
              rows={stats.map(({ id, s }) => ({ key: id, href: `/players/${player(id)?.slug}?range=season&season=${season.id}`, sort: [player(id)?.displayName ?? "", s.contests + s.attempts, null, s.winPct, s.firsts, s.longestWinStreak], cells: [
                <span key="n">{player(id)?.displayName}</span>, <span key="r">{s.contests + s.attempts}</span>, <span key="w">{formatRecord(s.wins, s.losses, s.draws, true)}</span>,
                <span key="p">{formatPct(s.winPct, 0)}</span>, <span key="f">{s.firsts}</span>, <span key="s">{s.longestWinStreak}</span>] }))} />
          </Panel>
          <Panel className="lg:col-span-5" title="Largest rating changes" note="Single results">
            <ul className="flex flex-col gap-2 text-[13px]">
              {swings.map((e) => <li key={e.resultId + e.playerId} className="flex justify-between gap-2"><Link href={`/results/${e.resultId}`} className="hover:text-accent">{player(e.playerId)?.displayName} <span className="text-fg-3">· {snap.names.pool(e.pool)}</span></Link><span className="num">{formatSigned(e.delta, 1)}</span></li>)}
            </ul>
            <div className="label mb-2 mt-5">Tournaments</div>
            {seasonTournaments.length ? <ul className="flex flex-col gap-2 text-[13px]">{seasonTournaments.map((t) => <li key={t.tournament.id} className="flex justify-between"><Link href={`/tournaments/${t.tournament.id}`} className="hover:text-accent">{t.tournament.name}</Link><span>{t.champion ? player(t.champion)?.displayName : "—"}</span></li>)}</ul> : <p className="text-[13px] text-fg-3">None completed this season.</p>}
          </Panel>
        </div>
      )}
      <p className="mt-4 text-xs text-fg-3">Season statistics use only results played during the season. Highest rating replays ratings within the season; most improved uses continuous career ratings.</p>
    </>
  );
}
