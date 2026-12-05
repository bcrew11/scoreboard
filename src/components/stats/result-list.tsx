import Link from "next/link";
import type { Snapshot } from "@/lib/domain/engine";
import { formatDate, formatNumber, formatTime, ordinal } from "@/lib/domain/format";
import { isTwoSided } from "@/lib/domain/stats";
import type { Contest } from "@/lib/domain/types";
import { EmptyState } from "../ui/empty";
import { cn } from "../ui/cn";

/** Compact chronological result list. Winners are marked by weight and position, not color. */
export function ResultList({ contests, names, limit = 10, timeZone, emptyText = "No results recorded for this selection.", showGame = true, highlightPlayer }: {
  contests: Contest[]; names: Snapshot["names"]; limit?: number; timeZone?: string; emptyText?: string; showGame?: boolean; highlightPlayer?: string | null;
}) {
  const items = [...contests].reverse().slice(0, limit);
  if (!items.length) return <EmptyState title="No results">{emptyText}</EmptyState>;
  return (
    <ul className="-my-1 divide-y divide-line/70">
      {items.map((c) => (
        <li key={c.resultId}>
          <Link href={`/results/${c.resultId}`} className="flex items-center gap-3 py-2.5 hover:bg-hover/50 md:-mx-2 md:px-2 md:rounded">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px]"><Line c={c} names={names} highlight={highlightPlayer} /></div>
              <div className="mt-0.5 truncate text-xs text-fg-3">
                {showGame && <>{names.game(c.gameId)} · </>}{names.category(c.categoryId)} · {formatDate(c.playedAt, timeZone)}
              </div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Line({ c, names, highlight }: { c: Contest; names: Snapshot["names"]; highlight?: string | null }) {
  const sideName = (ids: string[]) => ids.map(names.player).join(" & ");
  const strong = (ids: string[]) => cn(ids.includes(highlight ?? "") && "underline decoration-accent decoration-2 underline-offset-4");
  if (c.kind === "solo") {
    const s = c.sides[0]!;
    return <><span className={cn("font-medium", strong(s.playerIds))}>{sideName(s.playerIds)}</span> <span className="num text-fg-2">{c.format === "fastest_time" ? formatTime(s.timeMs, c.rules.decimals || 3) : formatNumber(s.score, c.rules.decimals)}</span></>;
  }
  if (isTwoSided(c)) {
    const [a, b] = c.sides as [Contest["sides"][0], Contest["sides"][0]];
    const draw = a.place === b.place;
    return (
      <>
        <span className={cn(!draw && "font-medium", strong(a.playerIds))}>{sideName(a.playerIds)}</span>
        {a.score != null && b.score != null && <span className="num mx-1.5 text-fg-2">{formatNumber(a.score, c.rules.decimals)}–{formatNumber(b.score, c.rules.decimals)}</span>}
        <span className="text-fg-3">{a.score == null ? (draw ? " drew " : " def. ") : ""}</span>
        <span className={cn("text-fg-2", strong(b.playerIds))}>{sideName(b.playerIds)}</span>
        {draw && <span className="ml-1.5 text-xs text-fg-3">Draw</span>}
      </>
    );
  }
  return (
    <span className="num">
      {c.sides.slice(0, 5).map((s, i) => (
        <span key={s.key} className={cn(i > 0 && "text-fg-2", i === 0 && "font-medium", strong(s.playerIds))}>
          {i > 0 && <span className="text-fg-3"> · </span>}{ordinal(s.place)} {sideName(s.playerIds)}
        </span>
      ))}
      {c.sides.length > 5 && <span className="text-fg-3"> +{c.sides.length - 5}</span>}
    </span>
  );
}
