import Link from "next/link";
import type { Dataset } from "@/lib/domain/engine";
import { formatPct, formatRecord } from "@/lib/domain/format";
import { headToHead, headToHeadMatrix } from "@/lib/domain/stats";
import type { Contest } from "@/lib/domain/types";
import { playerById } from "@/lib/view";
import { FormDots } from "../ui/bits";
import { EmptyState } from "../ui/empty";

/**
 * Player-vs-player records within one category: a matrix of every pairing and,
 * for each player, their record against each opponent. Uses every pairwise
 * outcome in the category (including categories kept out of the general head-to-head).
 */
export function CategoryHeadToHead({ d, contests, gameSlug, highlight }: { d: Dataset; contests: Contest[]; gameSlug: string; highlight?: string | null }) {
  const player = playerById(d);
  const ids = [...new Set(contests.filter((c) => c.kind === "versus").flatMap((c) => c.sides.flatMap((s) => s.playerIds)))]
    .sort((a, b) => (player(a)?.displayName ?? "").localeCompare(player(b)?.displayName ?? ""));
  if (ids.length < 2) return <EmptyState title="No player-vs-player results yet" />;
  const m = headToHeadMatrix(contests, ids, { allHeadToHead: true });
  const total = (id: string) => ids.filter((o) => o !== id).reduce((t, o) => {
    const r = m[id]![o]!;
    return { w: t.w + r.wins, l: t.l + r.losses, dr: t.dr + r.draws };
  }, { w: 0, l: 0, dr: 0 });
  const ranked = [...ids].sort((a, b) => {
    const ta = total(a), tb = total(b);
    const pa = ta.w + ta.l + ta.dr ? (ta.w + ta.dr / 2) / (ta.w + ta.l + ta.dr) : 0;
    const pb = tb.w + tb.l + tb.dr ? (tb.w + tb.dr / 2) / (tb.w + tb.l + tb.dr) : 0;
    return pb - pa || tb.w - ta.w;
  });
  return (
    <div className="flex flex-col gap-5">
      <div className="-mx-4 overflow-x-auto px-4">
        <table className="w-full text-[13px]">
          <caption className="sr-only">Record of each row player against each column player</caption>
          <thead>
            <tr>
              <th className="label sticky left-0 bg-surface pb-2 text-left font-medium">Player</th>
              <th className="label px-2 pb-2 text-right font-medium" title="Wins–losses against everyone">Overall</th>
              <th className="label px-2 pb-2 text-right font-medium">Win %</th>
              {ranked.map((o) => <th key={o} scope="col" className="label px-2 pb-2 text-right font-medium">vs {player(o)?.displayName}</th>)}
            </tr>
          </thead>
          <tbody>
            {ranked.map((r) => {
              const t = total(r);
              const n = t.w + t.l + t.dr;
              return (
                <tr key={r} className={`border-t border-line/70 ${r === highlight ? "bg-hover/40" : ""}`}>
                  <th scope="row" className="sticky left-0 bg-surface py-2 pr-3 text-left font-normal">{player(r)?.displayName}</th>
                  <td className="num px-2 py-2 text-right font-medium">{formatRecord(t.w, t.l, t.dr)}</td>
                  <td className="num px-2 py-2 text-right text-fg-2">{formatPct(n ? t.w / n : null, 0)}</td>
                  {ranked.map((c) => {
                    const v = m[r]?.[c];
                    if (r === c) return <td key={c} className="px-2 py-2 text-right text-fg-3">·</td>;
                    if (!v || v.wins + v.losses + v.draws === 0) return <td key={c} className="num px-2 py-2 text-right text-fg-3">—</td>;
                    return (
                      <td key={c} className="num px-2 py-2 text-right">
                        <Link href={`/head-to-head?a=${player(r)?.slug}&b=${player(c)?.slug}&game=${gameSlug}`} className={v.wins > v.losses ? "font-medium hover:text-accent" : "text-fg-2 hover:text-fg"}>
                          {formatRecord(v.wins, v.losses, v.draws)}
                        </Link>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="-mt-2 text-xs text-fg-3">Each cell is the row player&apos;s wins–losses against the column player. Select a cell for the full rivalry.</p>
      {highlight && ids.includes(highlight) && (
        <div>
          <div className="label mb-2">Your rivalries</div>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {ids.filter((o) => o !== highlight).map((o) => {
              const h = headToHead(contests, highlight, o, { allHeadToHead: true });
              if (!h.meetings) return null;
              return (
                <li key={o} className="flex items-center justify-between gap-2 rounded-md border border-line px-3 py-2 text-[13px]">
                  <span className="truncate">vs {player(o)?.displayName}</span>
                  <span className="flex items-center gap-2"><span className="num">{formatRecord(h.combined.wins, h.combined.losses, h.combined.draws)}</span><FormDots outcomes={h.lastFive} /></span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
