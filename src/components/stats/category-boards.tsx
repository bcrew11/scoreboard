import type { Dataset, Snapshot } from "@/lib/domain/engine";
import { formatDate, formatNumber, formatPct, formatRecord, formatTime } from "@/lib/domain/format";
import { soloLeaderboard } from "@/lib/domain/records";
import { isSoloFormat, type CategoryRules } from "@/lib/domain/rules";
import { playerStats } from "@/lib/domain/stats";
import { playerById } from "@/lib/view";
import { Badge, FormDots, PlayerLink } from "../ui/bits";
import { DataTable, type Column, type Row } from "../ui/data-table";
import { EmptyState } from "../ui/empty";

/** Leaderboard for a competitive (versus) scope: a rating pool plus traditional statistics. */
export function VersusLeaderboard({ d, snap, pool, contests, rules, minContests, highlight }: {
  d: Dataset; snap: Snapshot; pool: string; contests: Snapshot["contests"]; rules: CategoryRules; minContests: number; highlight?: string | null;
}) {
  const player = playerById(d);
  const ratings = snap.careerRatings.pools.get(pool);
  const ids = [...new Set(contests.flatMap((c) => c.sides.flatMap((s) => s.playerIds)))];
  if (!ids.length) return <EmptyState title="No results in this selection" />;
  const placement = rules.format === "multiplayer_placement" || (rules.format === "team" && rules.maxTeams > 2);
  const stats = ids.map((id) => ({ id, s: playerStats(contests, id, { allHeadToHead: true }), r: ratings?.get(id) }));
  stats.sort((a, b) => Number(a.s.contests < minContests) - Number(b.s.contests < minContests) || (b.r?.rating ?? 0) - (a.r?.rating ?? 0));
  const columns: Column[] = [
    { label: "#", width: "2.5rem" }, { label: "Player" },
    { label: "Rating", align: "right", sortable: true, title: "Career rating; P = provisional" },
    { label: "Contests", align: "right", sortable: true },
    ...(placement
      ? [{ label: "1st", align: "right" as const, sortable: true }, { label: "Avg place", align: "right" as const, sortable: true }, { label: "Podium", align: "right" as const, sortable: true, hideBelow: "sm" as const }, { label: "Pairwise", align: "right" as const, hideBelow: "md" as const, title: "Pairwise wins–losses against other house players" }]
      : [{ label: "W–L" + (rules.allowDraws ? "–D" : ""), align: "right" as const }, { label: "Win %", align: "right" as const, sortable: true }, { label: "Margin", align: "right" as const, sortable: true, hideBelow: "md" as const, title: "Average scoring margin" }]),
    { label: "Streak", align: "right", hideBelow: "md" },
    { label: "Form", align: "right", hideBelow: "lg" },
  ];
  let rank = 0;
  const rows: Row[] = stats.map(({ id, s, r }) => {
    const ranked = s.contests >= minContests;
    if (ranked) rank++;
    const p = player(id);
    return {
      key: id, highlight: id === highlight, muted: !ranked,
      sort: [ranked ? rank : null, p?.displayName ?? "", r?.rating ?? null, s.contests,
        ...(placement ? [s.firsts, s.avgPlacement == null ? null : -s.avgPlacement, s.podiumPct, null] : [null, s.winPct, s.avgMargin]), s.currentStreak?.length ?? 0, null],
      cells: [
        <span key="#" className="num font-semibold">{ranked ? rank : "–"}</span>,
        p ? <PlayerLink key="p" id={id} name={p.displayName} slug={p.slug} avatarUrl={p.avatarUrl} /> : "Former player",
        <span key="r" className={ranked && rank === 1 ? "font-semibold text-accent" : "font-medium"}>{r ? Math.round(r.rating) : "—"}{r?.provisional && <span className="ml-1 text-[10px] text-fg-3" title="Provisional">P</span>}</span>,
        <span key="c" className="text-fg-2">{s.contests}</span>,
        ...(placement
          ? [<span key="f">{s.firsts}</span>, <span key="a">{formatNumber(s.avgPlacement, 2)}</span>, <span key="po" className="text-fg-2">{formatPct(s.podiumPct, 0)}</span>, <span key="pw" className="text-fg-2">{formatRecord(s.pairwiseWins, s.pairwiseLosses, s.pairwiseDraws)}</span>]
          : [<span key="wl">{formatRecord(s.wins, s.losses, s.draws, rules.allowDraws)}</span>, <span key="wp">{formatPct(s.winPct)}</span>, <span key="m" className="text-fg-2">{s.avgMargin == null ? "—" : (s.avgMargin > 0 ? "+" : "") + formatNumber(s.avgMargin, 1)}</span>]),
        <span key="st" className="text-fg-2">{s.currentStreak ? `${s.currentStreak.type[0]!.toUpperCase()}${s.currentStreak.length}` : "—"}</span>,
        <FormDots key="fo" outcomes={s.recentForm} />,
      ],
    };
  });
  return (
    <>
      <DataTable columns={columns} rows={rows} caption="Category leaderboard" animateRows />
      <p className="mt-2 text-xs text-fg-3">Ranked after {minContests} contest{minContests === 1 ? "" : "s"}. Ratings are career ratings for {snap.names.pool(pool)}.</p>
    </>
  );
}

/** Leaderboard of personal bests for an individual-performance category (times, scores). */
export function SoloLeaderboard({ d, snap, categoryId, rules, minAttempts, timeZone, highlight }: {
  d: Dataset; snap: Snapshot; categoryId: string; rules: CategoryRules; minAttempts: number; timeZone: string; highlight?: string | null;
}) {
  const player = playerById(d);
  const board = soloLeaderboard(snap.records.personalBests, categoryId);
  if (!board.length) return <EmptyState title="No attempts recorded" />;
  const fmt = (v: number) => (rules.format === "fastest_time" ? formatTime(v, rules.decimals || 3) : formatNumber(v, rules.decimals) + (rules.unit ? ` ${rules.unit}` : ""));
  const columns: Column[] = [
    { label: "#", width: "2.5rem" }, { label: "Player" }, { label: rules.format === "fastest_time" ? "Best time" : "Best", align: "right", sortable: true },
    { label: "Gap", align: "right", title: "Difference from the house record" }, { label: "Attempts", align: "right", sortable: true, hideBelow: "sm" },
    { label: "Improved", align: "right", hideBelow: "md", title: "Improvement from first to best attempt" }, { label: "Set", align: "right", hideBelow: "md" },
  ];
  const rows: Row[] = board.map((b) => {
    const p = player(b.playerId);
    const first = b.progression[0]!.value;
    return {
      key: b.playerId, highlight: b.playerId === highlight, muted: b.attempts < minAttempts,
      sort: [b.rank, p?.displayName ?? "", rules.format === "highest_score" ? -b.best : b.best, b.gapToRecord, b.attempts, Math.abs(first - b.best), b.at],
      cells: [
        <span key="#" className="num font-semibold">{b.rank}</span>,
        p ? <PlayerLink key="p" id={b.playerId} name={p.displayName} slug={p.slug} avatarUrl={p.avatarUrl} /> : "Former player",
        <span key="b" className={b.rank === 1 ? "font-semibold text-accent" : "font-medium"}>{fmt(b.best)}</span>,
        <span key="g" className="text-fg-2">{b.gapToRecord === 0 ? "—" : "+" + (rules.format === "fastest_time" ? formatTime(b.gapToRecord) : formatNumber(b.gapToRecord, rules.decimals))}</span>,
        <span key="a" className="text-fg-2">{b.attempts}</span>,
        <span key="i" className="text-fg-2">{b.progression.length > 1 ? (rules.format === "fastest_time" ? formatTime(Math.abs(first - b.best)) : formatNumber(Math.abs(first - b.best), rules.decimals)) : "—"}</span>,
        <span key="d" className="text-fg-3">{formatDate(b.at, timeZone)}</span>,
      ],
    };
  });
  return <DataTable columns={columns} rows={rows} caption="Personal bests" />;
}

export function formatBadge(rules: CategoryRules) {
  return <Badge tone="muted">{isSoloFormat(rules.format) ? "Individual performance" : rules.format === "multiplayer_placement" ? "Placement" : rules.format === "team" ? "Teams" : "Head-to-head"}</Badge>;
}

