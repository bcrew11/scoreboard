import { requestNow } from "@/lib/time";
import { Filters } from "@/components/layout/filters";
import { Badge } from "@/components/ui/bits";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { formatDate, formatDuration, formatTime, formatNumber } from "@/lib/domain/format";
import type { HouseRecord } from "@/lib/domain/records";
import { parseFilter, playerById, recordScope, recordTitle, recordValue, type SearchParams } from "@/lib/view";

export const metadata = { title: "Records" };

export default async function RecordsPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const { dataset: d } = await loadData();
  const pf = parseFilter(await searchParams, d);
  const snap = buildSnapshot(d, pf.filter);
  const tz = viewer.settings.timezone;
  const player = playerById(d);
  const records = snap.records.records.filter((r) => (!pf.player || r.current.holders.some((h) => h.playerId === pf.player!.id) || r.history.some((e) => e.holders.some((h) => h.playerId === pf.player!.id))));
  const byGame = d.games.map((g) => ({ g, list: records.filter((r) => r.gameId === g.id) })).filter((x) => x.list.length);
  const order: HouseRecord["type"][] = ["category_best", "most_first_places", "longest_win_streak", "largest_margin", "highest_rating"];
  const proofs = new Set(d.results.filter((x) => x.proofPath).map((x) => x.id));
  const holders = (r: HouseRecord, i = r.history.length - 1) => r.history[i]!.holders.map((h) => player(h.playerId)?.displayName ?? "Former player").join(", ");

  return (
    <>
      <PageHeader title="Records" description={pf.allTime ? "All-time house records" : `Records set during ${pf.label.toLowerCase()}`}>
        <Filters d={d} />
      </PageHeader>
      {byGame.length === 0 ? <Panel><EmptyState title="No records yet">Records are established automatically as results are recorded.</EmptyState></Panel> : (
        <div className="flex flex-col gap-4">
          {byGame.map(({ g, list }) => (
            <Panel key={g.id} title={g.name} bodyClassName="p-0">
              <ul className="divide-y divide-line">
                {list.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || (a.categoryId ?? "").localeCompare(b.categoryId ?? "")).map((r) => (
                  <li key={r.key} id={r.key} className="scroll-mt-20">
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 hover:bg-hover/50">
                        <div className="min-w-0">
                          <div className="text-[13px]">{recordTitle(r, snap.names)} <span className="text-fg-3">· {recordScope(r, snap.names)}</span></div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-fg-3">
                            <span className="text-fg-2">{holders(r)}</span>
                            {r.current.holders.filter((h) => h.resultId && proofs.has(h.resultId)).map((h) => (
                              <a key={h.resultId} href={`/results/${h.resultId}`} className="text-fg-2 underline-offset-2 hover:text-fg hover:underline">Photo</a>
                            ))}
                            {r.current.holders.length > 1 && <Badge tone="muted">Tied</Badge>}
                            <span>· set {formatDate(r.current.establishedAt, tz)} · held {formatDuration(requestNow() - r.current.establishedAt)}</span>
                            {r.history.length > 1 && <span>· {r.history.length - 1} previous</span>}
                          </div>
                        </div>
                        <span className="num shrink-0 text-xl font-semibold text-accent md:text-2xl">{recordValue(r, r.current.value, d)}</span>
                      </summary>
                      {r.history.length > 1 && (
                        <div className="border-t border-line/70 bg-bg-2/50 px-4 py-3">
                          <div className="label mb-2">Progression</div>
                          <table className="w-full text-[13px]">
                            <thead><tr className="text-left"><th className="label pb-1 font-medium">Value</th><th className="label pb-1 font-medium">Holder</th><th className="label hidden pb-1 font-medium sm:table-cell">Set</th><th className="label hidden pb-1 font-medium sm:table-cell">Broken</th><th className="label pb-1 text-right font-medium">Improvement</th></tr></thead>
                            <tbody>
                              {[...r.history].reverse().map((e, i) => (
                                <tr key={i} className="border-t border-line/50">
                                  <td className="num py-1.5">{recordValue(r, e.value, d)}</td>
                                  <td className="py-1.5 text-fg-2">{e.holders.map((h) => player(h.playerId)?.displayName).join(", ")}</td>
                                  <td className="hidden py-1.5 text-fg-3 sm:table-cell">{formatDate(e.establishedAt, tz)}</td>
                                  <td className="hidden py-1.5 text-fg-3 sm:table-cell">{e.brokenAt ? formatDate(e.brokenAt, tz) : "Current"}</td>
                                  <td className="num py-1.5 text-right text-fg-2">{e.improvement == null ? "—" : r.valueKind === "time" ? `−${formatTime(e.improvement)}` : `${r.better === "lower" ? "−" : "+"}${formatNumber(e.improvement)}`}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </details>
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
