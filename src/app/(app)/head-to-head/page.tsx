import Link from "next/link";
import { ProgressionChart } from "@/components/charts/charts";
import { recordCategoryIds, recordsHeldBoard, RecordsHeldTable } from "@/components/stats/records-held";
import { ResultList } from "@/components/stats/result-list";
import { FormDots } from "@/components/ui/bits";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { Stat } from "@/components/ui/stat";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { formatNumber, formatPct, formatRecord } from "@/lib/domain/format";
import { headToHead, headToHeadMatrix } from "@/lib/domain/stats";
import { one, parseFilter, type SearchParams } from "@/lib/view";

export const metadata = { title: "Head-to-head" };

export default async function HeadToHeadPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const { dataset: d } = await loadData();
  const pf = parseFilter(sp, d);
  const snap = buildSnapshot(d, { ...pf.filter, playerId: null });
  const tz = viewer.settings.timezone;
  const players = d.players.filter((p) => !p.archived);
  const me = d.players.find((p) => p.id === viewer.playerId);
  const a = d.players.find((p) => p.slug === one(sp.a)) ?? me ?? players[0];
  const b = d.players.find((p) => p.slug === one(sp.b) && p.id !== a?.id) ?? players.find((p) => p.id !== a?.id);
  const h = a && b ? headToHead(snap.contests, a.id, b.id) : null;
  const matrix = headToHeadMatrix(snap.contests, players.map((p) => p.id));
  // Categories with their own player-vs-player records (e.g. Hot Seat races).
  const separateCats = [...new Set(snap.contests.filter((c) => c.rules.countsInHeadToHead === false).map((c) => c.categoryId))];
  const separate = a && b ? separateCats
    .map((catId) => ({ catId, h: headToHead(snap.contests.filter((c) => c.categoryId === catId), a.id, b.id, { allHeadToHead: true }) }))
    .filter((x) => x.h.meetings > 0) : [];
  // Most records per game, for games with individual-performance categories.
  const recordGames = d.games
    .filter((g) => !pf.game || g.id === pf.game.id)
    .map((g) => ({ game: g, ids: recordCategoryIds(snap, g.id) }))
    .filter((x) => x.ids.size > 0)
    .map((x) => ({ ...x, board: recordsHeldBoard(snap, x.ids) }));
  const sel = "h-9 rounded-md border border-line bg-surface px-3 text-sm";

  return (
    <>
      <PageHeader title="Head-to-head" description={pf.label}>
        <form className="flex flex-wrap items-center gap-2">
          <select name="a" defaultValue={a?.slug} aria-label="First player" className={sel}>{players.map((p) => <option key={p.id} value={p.slug}>{p.displayName}</option>)}</select>
          <span className="text-sm text-fg-3">vs</span>
          <select name="b" defaultValue={b?.slug} aria-label="Second player" className={sel}>{players.map((p) => <option key={p.id} value={p.slug}>{p.displayName}</option>)}</select>
          <select name="range" defaultValue={pf.range} aria-label="Time period" className={sel}>
            <option value="all">All time</option><option value="season">Current season</option><option value="30d">Last 30 days</option><option value="7d">Last 7 days</option>
          </select>
          <select name="game" defaultValue={pf.game?.slug ?? ""} aria-label="Game" className={sel}><option value="">All games</option>{d.games.map((g) => <option key={g.id} value={g.slug}>{g.name}</option>)}</select>
          <button className={buttonClass("default", "md")}>Compare</button>
        </form>
      </PageHeader>

      {!a || !b || !h ? <Panel><EmptyState title="Two players are needed" /></Panel> : (
        <div className="grid gap-4 lg:grid-cols-12">
          <section className="rounded-lg border border-line bg-surface p-5 lg:col-span-12">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
              <Link href={`/players/${a.slug}`} className="truncate text-right text-lg font-medium hover:text-accent md:text-xl">{a.displayName}</Link>
              <div className="num text-center text-[40px] font-semibold leading-none tracking-tight md:text-[56px]">
                <span className={h.combined.wins > h.combined.losses ? "text-accent" : ""}>{h.combined.wins}</span>
                <span className="mx-2 text-fg-3">–</span>
                <span className={h.combined.losses > h.combined.wins ? "text-accent" : ""}>{h.combined.losses}</span>
                {h.combined.draws > 0 && <span className="ml-3 text-2xl text-fg-3">{h.combined.draws}D</span>}
              </div>
              <Link href={`/players/${b.slug}`} className="truncate text-lg font-medium hover:text-accent md:text-xl">{b.displayName}</Link>
            </div>
            <p className="mt-2 text-center text-xs text-fg-3">All meetings: direct contests plus pairwise outcomes from multiplayer placements</p>
            <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 md:grid-cols-6">
              <Stat label="Shared contests" value={h.meetings} />
              <Stat label="Direct record" text={<span className="num">{formatRecord(h.direct.wins, h.direct.losses, h.direct.draws, true)}</span>} sub="Two-sided contests" />
              <Stat label={`${a.displayName} win %`} value={h.direct.winPctA} kind="pct" />
              <Stat label="Pairwise" text={<span className="num">{formatRecord(h.pairwise.wins, h.pairwise.losses, h.pairwise.draws)}</span>} sub="From placements" />
              <Stat label="Current streak" text={h.currentStreak ? `${h.currentStreak.type === "draw" ? "Draws" : h.currentStreak.type === "win" ? a.displayName : b.displayName} ${h.currentStreak.length}` : "—"} size="sm" />
              <Stat label="Longest streaks" text={<span className="num">{h.longestStreakA} · {h.longestStreakB}</span>} sub={`${a.displayName} · ${b.displayName}`} size="sm" />
            </div>
          </section>

          <Panel className="lg:col-span-8" title="Rivalry progression" note={`Running difference, ${a.displayName} minus ${b.displayName}`}>
            {h.progression.length ? <ProgressionChart data={h.progression.map((x, i) => ({ x: i + 1, diff: x.diff }))} series={[{ key: "diff", label: "Difference", role: "primary" }]} baseline={0} valueFormat="signed" xFormat="index" /> : <EmptyState title="They have not met" />}
          </Panel>
          <Panel className="lg:col-span-4" title="Form">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-[13px]">
              <dt className="text-fg-2">Last 5</dt><dd className="text-right"><FormDots outcomes={h.lastFive} /></dd>
              <dt className="text-fg-2">Last 10</dt><dd className="num text-right">{formatRecord(h.lastTen.filter((o) => o === "win").length, h.lastTen.filter((o) => o === "loss").length, h.lastTen.filter((o) => o === "draw").length)}</dd>
              <dt className="text-fg-2">Average margin</dt><dd className="num text-right">{h.avgMarginA == null ? "—" : `${h.avgMarginA > 0 ? "+" : ""}${formatNumber(h.avgMarginA, 1)} ${a.displayName}`}</dd>
              <dt className="text-fg-2">Largest win, {a.displayName}</dt><dd className="num text-right">{h.largestVictoryA ? <Link href={`/results/${h.largestVictoryA.resultId}`} className="hover:text-accent">+{h.largestVictoryA.margin}</Link> : "—"}</dd>
              <dt className="text-fg-2">Largest win, {b.displayName}</dt><dd className="num text-right">{h.largestVictoryB ? <Link href={`/results/${h.largestVictoryB.resultId}`} className="hover:text-accent">+{h.largestVictoryB.margin}</Link> : "—"}</dd>
            </dl>
          </Panel>

          <Panel className="lg:col-span-6" title="By game">
            {h.byGame.size ? <ul className="flex flex-col gap-2 text-[13px]">{[...h.byGame.entries()].map(([g, t]) => <li key={g} className="flex justify-between"><span className="text-fg-2">{snap.names.game(g)}</span><span className="num">{formatRecord(t.wins, t.losses, t.draws, true)} · {formatPct(t.wins + t.losses + t.draws ? t.wins / (t.wins + t.losses + t.draws) : null, 0)}</span></li>)}</ul> : <EmptyState title="No shared games" />}
          </Panel>
          <Panel className="lg:col-span-6" title="By category">
            {h.byCategory.size ? <ul className="flex flex-col gap-2 text-[13px]">{[...h.byCategory.entries()].map(([c, t]) => <li key={c} className="flex justify-between"><span className="text-fg-2">{snap.names.category(c)}</span><span className="num">{formatRecord(t.wins, t.losses, t.draws, true)}</span></li>)}</ul> : <EmptyState title="No shared categories" />}
          </Panel>
          {separate.map(({ catId, h: sh }) => (
            <Panel key={catId} className="lg:col-span-12" title={`${snap.names.game(d.categories.find((c) => c.id === catId)?.gameId ?? "")} · ${snap.names.category(catId)}`} note="Separate from the head-to-head record above">
              <div className="grid grid-cols-2 gap-x-4 gap-y-5 md:grid-cols-6">
                <Stat label="Record" text={<span className="num">{formatRecord(sh.combined.wins, sh.combined.losses, sh.combined.draws)}</span>} sub={`${a.displayName} first`} />
                <Stat label={`${a.displayName} win %`} value={sh.combined.wins + sh.combined.losses + sh.combined.draws ? sh.combined.wins / (sh.combined.wins + sh.combined.losses + sh.combined.draws) : null} kind="pct" />
                <Stat label="Races together" value={sh.meetings} />
                <Stat label="Current streak" size="sm" text={sh.currentStreak ? `${sh.currentStreak.type === "draw" ? "Draws" : sh.currentStreak.type === "win" ? a.displayName : b.displayName} ${sh.currentStreak.length}` : "—"} />
                <Stat label="Longest streaks" size="sm" text={<span className="num">{sh.longestStreakA} · {sh.longestStreakB}</span>} sub={`${a.displayName} · ${b.displayName}`} />
                <Stat label="Last 10" size="sm" text={<span className="num">{formatRecord(sh.lastTen.filter((o) => o === "win").length, sh.lastTen.filter((o) => o === "loss").length, sh.lastTen.filter((o) => o === "draw").length)}</span>} sub={<FormDots outcomes={sh.lastFive} />} />
              </div>
            </Panel>
          ))}

          <Panel className="lg:col-span-12" title="Shared match history">
            <ResultList contests={h.history.map((m) => m.contest)} names={snap.names} timeZone={tz} limit={50} highlightPlayer={a.id} />
          </Panel>
        </div>
      )}

      <Panel className="mt-4" title="Matrix" note="Row player's record against column player, all meetings">
        {players.length < 2 ? <EmptyState title="Not enough players" /> : (
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full text-[13px]">
              <thead><tr><th className="label sticky left-0 bg-surface pb-2 text-left" />{players.map((p) => <th key={p.id} scope="col" className="label px-2 pb-2 text-right font-medium">{p.displayName}</th>)}</tr></thead>
              <tbody>
                {players.map((r) => (
                  <tr key={r.id} className="border-t border-line/70">
                    <th scope="row" className="sticky left-0 bg-surface py-2 pr-3 text-left font-normal">{r.displayName}</th>
                    {players.map((c) => {
                      const v = matrix[r.id]?.[c.id];
                      return <td key={c.id} className="num px-2 py-2 text-right">{r.id === c.id ? <span className="text-fg-3">·</span> : v && v.wins + v.losses + v.draws > 0 ? (
                        <Link href={`/head-to-head?a=${r.slug}&b=${c.slug}`} className={v.wins > v.losses ? "font-medium text-fg hover:text-accent" : "text-fg-2 hover:text-fg"}>{formatRecord(v.wins, v.losses, v.draws)}</Link>
                      ) : <span className="text-fg-3">—</span>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {recordGames.length > 0 && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {recordGames.map(({ game, board }) => (
            <Panel key={game.id} title={`${game.name} · most records`} note="Current house records; a tied record counts for each holder" bodyClassName="px-4 pb-2 pt-1"
              action={<Link href={`/games/${game.slug}?cat=h2h`} className="text-xs text-fg-2 hover:text-fg">Game head-to-head</Link>}>
              <RecordsHeldTable d={d} board={board} viewerPlayerId={viewer.playerId} compact playedLabel={game.slug === "trackmania" ? "Tracks driven" : "Categories played"} />
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
