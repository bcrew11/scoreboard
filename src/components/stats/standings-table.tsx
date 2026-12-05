import type { Dataset } from "@/lib/domain/engine";
import { formatNumber } from "@/lib/domain/format";
import type { StandingRow } from "@/lib/domain/standings";
import { playerById } from "@/lib/view";
import { Badge, PlayerLink, RankDelta } from "../ui/bits";
import { DataTable, type Column, type Row } from "../ui/data-table";
import { EmptyState } from "../ui/empty";

/** Championship standings. Ineligible players are listed with the reason, never ranked as zero. */
export function StandingsTable({ rows, d, movement, compact, highlight, showGames = !compact }: {
  rows: StandingRow[]; d: Dataset; movement?: Map<string, number>; compact?: boolean; highlight?: string | null; showGames?: boolean;
}) {
  const player = playerById(d);
  const visible = rows.filter((r) => r.totalContests > 0 || !compact);
  if (!visible.some((r) => r.totalContests > 0)) return <EmptyState title="No standings yet">Standings appear once results are recorded.</EmptyState>;
  const games = d.games.filter((g) => g.includeInOverall && !g.archived && rows.some((r) => r.contributions.some((c) => c.gameId === g.id)));
  const columns: Column[] = [
    { label: "#", width: "2.5rem" },
    { label: "Player" },
    ...(movement ? [{ label: "Δ", align: "center" as const, title: "Change in rank over the last 7 days", hideBelow: "sm" as const }] : []),
    { label: "Score", align: "right", sortable: !compact, title: "Championship score, 0–100" },
    ...(showGames ? games.map((g) => ({ label: g.name, align: "right" as const, sortable: true, hideBelow: "lg" as const })) : []),
    { label: "Games", align: "right", sortable: !compact, hideBelow: "md" },
    { label: "Contests", align: "right", sortable: !compact, hideBelow: compact ? "md" : undefined },
  ];
  const data: Row[] = visible.map((r) => {
    const p = player(r.playerId);
    const byGame = new Map(r.contributions.map((c) => [c.gameId, c.score]));
    return {
      key: r.playerId,
      highlight: r.playerId === highlight,
      muted: !r.eligible,
      sort: [r.rank, p?.displayName ?? "", ...(movement ? [movement.get(r.playerId) ?? 0] : []), r.score, ...(showGames ? games.map((g) => byGame.get(g.id) ?? null) : []), r.gamesCounted, r.totalContests],
      cells: [
        <span key="r" className="num font-semibold">{r.rank ?? "–"}</span>,
        <span key="p" className="flex min-w-0 items-center gap-2">
          {p ? <PlayerLink id={p.id} name={p.displayName} slug={p.slug} avatarUrl={p.avatarUrl} /> : "Former player"}
          {!r.eligible && r.reason && <Badge tone="muted" className="hidden sm:inline-flex">{r.reason}</Badge>}
        </span>,
        ...(movement ? [<RankDelta key="d" delta={movement.get(r.playerId)} />] : []),
        <span key="s" className={r.rank === 1 ? "font-semibold text-accent" : "font-medium"}>{formatNumber(r.score, 1)}</span>,
        ...(showGames ? games.map((g) => <span key={g.id} className="text-fg-2">{formatNumber(byGame.get(g.id), 1)}</span>) : []),
        <span key="g" className="text-fg-2">{r.gamesCounted}</span>,
        <span key="c" className="text-fg-2">{r.totalContests}</span>,
      ],
    };
  });
  return <DataTable columns={columns} rows={data} animateRows dense={compact} caption="Championship standings" />;
}
