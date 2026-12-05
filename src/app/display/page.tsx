import { DisplayRotator, type DisplayView } from "@/components/display/display-rotator";
import { RealtimeRefresher } from "@/components/layout/realtime";
import { BracketView } from "@/components/tournaments/bracket";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { formatDate, formatNumber, formatTime, ordinal } from "@/lib/domain/format";
import { isTwoSided } from "@/lib/domain/stats";
import { ratingLeaderboard } from "@/lib/domain/standings";
import { recordScope, recordTitle, recordValue } from "@/lib/view";

export const metadata = { title: "Display" };

export default async function DisplayPage() {
  const viewer = await requireViewer();
  const { dataset: d, tournaments } = await loadData();
  const snap = buildSnapshot(d);
  const n = snap.names;
  const tz = viewer.settings.timezone;
  const row = "flex items-center justify-between border-b border-line py-[0.55em]";
  const views: DisplayView[] = [];

  const ranked = snap.standings.filter((r) => r.totalContests > 0).slice(0, 10);
  views.push({
    key: "standings", title: "Standings", subtitle: "Championship score, 0–100",
    content: ranked.length ? (
      <ol className="text-[1.6em]">
        {ranked.map((r) => (
          <li key={r.playerId} className={row}>
            <span className="flex items-center gap-[1em]"><span className="num w-[1.5em] font-semibold text-fg-2">{r.rank ?? "–"}</span>{n.player(r.playerId)}</span>
            <span className={`num font-semibold ${r.rank === 1 ? "text-accent" : ""}`}>{r.eligible ? formatNumber(r.score, 1) : <span className="text-[0.6em] font-normal text-fg-3">{r.reason}</span>}</span>
          </li>
        ))}
      </ol>
    ) : <p className="text-[1.4em] text-fg-2">No results yet.</p>,
  });

  const lastGame = snap.allContests[snap.allContests.length - 1]?.gameId;
  if (lastGame) {
    const pool = [...snap.careerRatings.pools.keys()].find((p) => p === `game:${lastGame}`) ?? [...snap.careerRatings.pools.keys()].find((p) => d.categories.find((c) => `cat:${c.id}` === p)?.gameId === lastGame);
    if (pool) views.push({
      key: "game", title: n.pool(pool), subtitle: "Ratings",
      content: <ol className="text-[1.6em]">{ratingLeaderboard(snap.careerRatings, pool).slice(0, 10).map((r, i) => (
        <li key={r.playerId} className={row}><span className="flex gap-[1em]"><span className="num w-[1.5em] font-semibold text-fg-2">{i + 1}</span>{n.player(r.playerId)}</span><span className={`num font-semibold ${i === 0 ? "text-accent" : ""}`}>{Math.round(r.rating)}{r.provisional && <span className="ml-2 text-[0.5em] text-fg-3">P</span>}</span></li>
      ))}</ol>,
    });
  }

  const recent = [...snap.allContests].reverse().slice(0, 8);
  views.push({
    key: "recent", title: "Recent results",
    content: <ul className="text-[1.35em]">{recent.map((c) => {
      const text = c.kind === "solo" ? `${n.player(c.sides[0]!.playerIds[0]!)} · ${c.format === "fastest_time" ? formatTime(c.sides[0]!.timeMs) : formatNumber(c.sides[0]!.score)}`
        : isTwoSided(c) ? `${c.sides[0]!.playerIds.map(n.player).join(" & ")} ${c.sides[0]!.score != null && c.sides[1]!.score != null ? `${formatNumber(c.sides[0]!.score)}–${formatNumber(c.sides[1]!.score)}` : c.sides[0]!.place === c.sides[1]!.place ? "drew" : "def."} ${c.sides[1]!.playerIds.map(n.player).join(" & ")}`
        : c.sides.slice(0, 4).map((s) => `${ordinal(s.place)} ${s.playerIds.map(n.player).join(" & ")}`).join(" · ");
      return <li key={c.resultId} className={row}><span className="num">{text}</span><span className="text-[0.7em] text-fg-3">{n.game(c.gameId)} · {formatDate(c.playedAt, tz)}</span></li>;
    })}</ul>,
  });

  const records = snap.records.records.filter((r) => r.type === "category_best").sort((a, b) => b.current.establishedAt - a.current.establishedAt).slice(0, 8);
  if (records.length) views.push({
    key: "records", title: "Records",
    content: <ul className="grid grid-cols-2 gap-x-[3vw] text-[1.3em]">{records.map((r) => (
      <li key={r.key} className={row}><span><span className="block">{recordScope(r, n)}</span><span className="text-[0.7em] text-fg-2">{recordTitle(r, n)} · {r.current.holders.map((h) => n.player(h.playerId)).join(", ")}</span></span><span className="num text-[1.3em] font-semibold text-accent">{recordValue(r, r.current.value, d)}</span></li>
    ))}</ul>,
  });

  const active = tournaments.find((t) => t.tournament.status === "active" && t.tournament.format !== "round_robin");
  if (active) views.push({ key: "bracket", title: active.tournament.name, subtitle: "Bracket", content: <div className="origin-top-left scale-[1.4]"><BracketView state={active} name={n.player} canEnter={false} isAdmin={false} /></div> });

  return (
    <>
      <DisplayRotator views={views} interval={viewer.settings.display.intervalSeconds} rotate={viewer.settings.display.rotate} />
      <RealtimeRefresher />
    </>
  );
}
