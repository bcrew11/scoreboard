import Link from "next/link";
import type { ActivityItem, ActivityLink } from "@/lib/domain/activity";
import { formatDate } from "@/lib/domain/format";
import { EmptyState } from "../ui/empty";

export function hrefFor(link: ActivityLink, slugOf: (playerId: string) => string | undefined, gameSlug: (id: string) => string | undefined): string {
  switch (link.kind) {
    case "player": return `/players/${slugOf(link.id) ?? ""}`;
    case "result": return `/results/${link.id}`;
    case "game": return `/games/${gameSlug(link.id) ?? ""}`;
    case "record": return `/records#${encodeURIComponent(link.id)}`;
    case "tournament": return `/tournaments/${link.id}`;
  }
}

const TYPE_LABEL: Record<ActivityItem["type"], string> = {
  result: "Result", record: "Record", rank_change: "Standings", milestone: "Milestone", tournament: "Tournament", correction: "Correction",
};

export function ActivityFeed({ items, slugOf, gameSlug, timeZone, limit = 50 }: {
  items: ActivityItem[]; slugOf: (id: string) => string | undefined; gameSlug: (id: string) => string | undefined; timeZone?: string; limit?: number;
}) {
  if (!items.length) return <EmptyState title="No activity yet">Activity appears here as results are recorded.</EmptyState>;
  return (
    <ol className="-my-1 divide-y divide-line/70">
      {items.slice(0, limit).map((it) => (
        <li key={it.id} className="grid grid-cols-[5.5rem_1fr] gap-3 py-2.5 text-[13px] md:grid-cols-[6.5rem_1fr_auto]">
          <span className="label pt-px">{TYPE_LABEL[it.type]}</span>
          <p className="min-w-0">
            {it.tokens.map((t, i) => (typeof t === "string" ? <span key={i} className="text-fg-2">{t}</span> : (
              <Link key={i} href={hrefFor(t.link, slugOf, gameSlug)} className="text-fg hover:text-accent">{t.text}</Link>
            )))}
          </p>
          <time className="col-start-2 text-xs text-fg-3 md:col-start-auto md:text-right" dateTime={new Date(it.at).toISOString()}>{formatDate(it.at, timeZone)}</time>
        </li>
      ))}
    </ol>
  );
}
