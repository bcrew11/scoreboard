import Link from "next/link";
import { EditResultForm } from "@/components/admin/edit-result";
import { ReviewButtons } from "@/components/admin/review-buttons";
import { AddResultButton } from "@/components/entry/add-result-button";
import { Badge } from "@/components/ui/bits";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { LinkTabs } from "@/components/ui/tabs";
import { loadData } from "@/lib/data/load";
import { requireAdmin } from "@/lib/data/viewer";
import { buildNames } from "@/lib/domain/engine";
import { formatDate, formatNumber, formatTime } from "@/lib/domain/format";
import type { RawResult } from "@/lib/domain/types";
import { createClient } from "@/lib/supabase/server";
import { one, type SearchParams } from "@/lib/view";

export const metadata = { title: "Results · Administration" };

export default async function AdminResults({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireAdmin();
  const sp = await searchParams;
  const { dataset: d } = await loadData();
  const names = buildNames(d);
  const tz = viewer.settings.timezone;
  const view = one(sp.view) ?? "all";
  const supabase = await createClient();
  const { data: corrections } = await supabase.from("correction_requests").select("id, result_id, reason, created_at, status").eq("status", "open").order("created_at");
  const edit = d.results.find((r) => r.id === one(sp.edit));
  const q = (one(sp.q) ?? "").toLowerCase();
  const player = d.players.find((p) => p.slug === one(sp.player));
  const game = d.games.find((g) => g.slug === one(sp.game));
  const from = one(sp.from), to = one(sp.to);
  const status = one(sp.status) ?? "";
  let list = [...d.results].reverse().filter((r) =>
    (view !== "review" || r.status === "pending" || r.status === "disputed") &&
    (!status || r.status === status) && (!player || r.participants.some((p) => p.playerId === player.id)) && (!game || r.gameId === game.id) &&
    (!from || r.playedAt >= from) && (!to || r.playedAt <= `${to}T23:59:59Z`) &&
    (!q || `${names.game(r.gameId)} ${names.category(r.categoryId)} ${r.participants.map((p) => names.player(p.playerId)).join(" ")} ${r.notes ?? ""}`.toLowerCase().includes(q)));
  const total = list.length;
  list = list.slice(0, 100);
  const summary = (r: RawResult) => [...r.participants].sort((a, b) => (a.placement ?? 0) - (b.placement ?? 0)).map((p) =>
    `${names.player(p.playerId)}${p.score != null ? ` ${formatNumber(p.score, r.rules.decimals)}` : ""}${p.timeMs != null ? ` ${formatTime(p.timeMs)}` : ""}`).join(" · ");
  const inp = "h-8 rounded-md border border-line bg-surface px-2.5 text-[13px]";
  return (
    <>
      <PageHeader title="Results" actions={<AddResultButton label="Enter historical result" />} />
      <div className="mb-4"><LinkTabs param="view" tabs={[{ label: "All results", value: "all", href: "/admin/results" }, { label: `Review (${d.results.filter((r) => r.status === "pending" || r.status === "disputed").length + (corrections?.length ?? 0)})`, value: "review", href: "/admin/results?view=review" }]} /></div>

      {edit && (
        <Panel className="mb-4" title={`Edit · ${names.game(edit.gameId)} · ${names.category(edit.categoryId)}`} note={`Recorded under rules v${edit.ruleVersion}`} action={<Link href="/admin/results" className="text-xs text-fg-2">Close</Link>}>
          <EditResultForm id={edit.id} rules={edit.rules} participants={edit.participants} teams={edit.teams} playedAt={edit.playedAt} notes={edit.notes ?? null}
            players={d.players.map((p) => ({ id: p.id, name: p.displayName }))} />
        </Panel>
      )}

      {view === "review" && (
        <Panel className="mb-4" title="Correction requests">
          {corrections?.length ? (
            <ul className="divide-y divide-line/70">
              {corrections.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-[13px]">
                  <div className="min-w-0"><div>{c.reason}</div><div className="text-xs text-fg-3">{formatDate(c.created_at, tz, true)} · <Link href={`/admin/results?view=review&edit=${c.result_id}`} className="underline">Open result</Link></div></div>
                  <ReviewButtons kind="correction" id={c.id} />
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No open requests" />}
        </Panel>
      )}

      <Panel title={view === "review" ? "Pending and disputed" : "Results"} note={`${total} match${total === 1 ? "" : "es"}${total > 100 ? ", showing 100" : ""}`}>
        <form className="mb-3 flex flex-wrap gap-2">
          <input type="hidden" name="view" value={view} />
          <input name="q" defaultValue={q} placeholder="Search" className={inp} />
          <select name="player" defaultValue={player?.slug ?? ""} className={inp} aria-label="Player"><option value="">All players</option>{d.players.map((p) => <option key={p.id} value={p.slug}>{p.displayName}</option>)}</select>
          <select name="game" defaultValue={game?.slug ?? ""} className={inp} aria-label="Game"><option value="">All games</option>{d.games.map((g) => <option key={g.id} value={g.slug}>{g.name}</option>)}</select>
          <select name="status" defaultValue={status} className={inp} aria-label="Status"><option value="">Any status</option>{["official", "pending", "disputed", "rejected", "voided"].map((s) => <option key={s} value={s}>{s}</option>)}</select>
          <input type="date" name="from" defaultValue={from} className={inp} aria-label="From" /><input type="date" name="to" defaultValue={to} className={inp} aria-label="To" />
          <button className={buttonClass("default", "sm")}>Filter</button>
        </form>
        {list.length === 0 ? <EmptyState title="No results match" /> : (
          <ul className="divide-y divide-line/70">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-[13px]">
                <div className="min-w-0 flex-1">
                  <div className="truncate">{summary(r)}</div>
                  <div className="text-xs text-fg-3">{names.game(r.gameId)} · {names.category(r.categoryId)} · played {formatDate(r.playedAt, tz, true)} · submitted {formatDate(r.submittedAt, tz, true)}</div>
                </div>
                {r.status !== "official" && <Badge tone={r.status === "voided" || r.status === "rejected" ? "muted" : "accent"}>{r.status}</Badge>}
                <Link href={`/results/${r.id}`} className="text-xs text-fg-2 hover:text-fg">View</Link>
                <Link href={`/admin/results?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string")) as Record<string, string>, edit: r.id })}`} className="text-xs text-fg-2 hover:text-fg">Edit</Link>
                <ReviewButtons kind={r.status === "pending" || r.status === "disputed" ? "result" : r.status === "voided" ? "voided" : "official"} id={r.id} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
