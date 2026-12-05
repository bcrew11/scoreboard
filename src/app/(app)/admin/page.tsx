import Link from "next/link";
import { PageHeader, Panel } from "@/components/ui/panel";
import { Stat } from "@/components/ui/stat";
import { loadData } from "@/lib/data/load";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Administration" };

export default async function AdminHome() {
  const supabase = await createClient();
  const { dataset: d } = await loadData();
  const [{ data: report }, { count: openCorrections }] = await Promise.all([
    supabase.rpc("integrity_report"),
    supabase.from("correction_requests").select("id", { count: "exact", head: true }).eq("status", "open"),
  ]);
  const r = (report ?? {}) as Record<string, number>;
  const issues = ["resultsWithoutParticipants", "resultsWithStaleRuleVersion", "teamResultsMissingTeams"].reduce((s, k) => s + (r[k] ?? 0), 0);
  return (
    <>
      <PageHeader title="Overview" />
      <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-5 md:grid-cols-5">
        <Stat label="Results" value={d.results.length} />
        <Stat label="Awaiting review" value={r.pendingResults ?? 0} accent={(r.pendingResults ?? 0) > 0} />
        <Stat label="Correction requests" value={openCorrections ?? 0} accent={(openCorrections ?? 0) > 0} />
        <Stat label="Integrity issues" value={issues} accent={issues > 0} />
        <Stat label="Outside any season" value={r.resultsOutsideAnySeason ?? 0} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {[
          ["Review results", "/admin/results?view=review", "Pending, disputed and correction requests."],
          ["Add a game", "/admin/games", "Create games and categories without code changes."],
          ["Invite a player", "/admin/players", "Accounts are created by invitation only."],
          ["Seasons", "/admin/seasons", "Create, close and reopen seasons."],
          ["Export data", "/admin/data", "CSV and JSON exports, imports and recalculation."],
          ["Audit log", "/admin/audit", "Every administrative change, with before and after."],
        ].map(([t, h, s]) => (
          <Link key={h} href={h!} className="rounded-lg border border-line bg-surface p-4 hover:border-line-strong">
            <div className="text-sm font-medium">{t}</div><div className="mt-1 text-xs text-fg-2">{s}</div>
          </Link>
        ))}
      </div>
      <Panel className="mt-4" title="Integrity checks" note={r.checkedAt ? `Checked ${new Date(r.checkedAt as unknown as string).toLocaleTimeString()}` : undefined}>
        <ul className="grid gap-2 text-[13px] sm:grid-cols-2">
          {Object.entries(r).filter(([k]) => k !== "checkedAt").map(([k, v]) => (
            <li key={k} className="flex justify-between"><span className="text-fg-2">{k.replace(/([A-Z])/g, " $1").toLowerCase()}</span><span className="num">{v}</span></li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
