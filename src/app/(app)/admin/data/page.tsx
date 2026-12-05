import { Flash } from "@/components/admin/flash";
import { ImportPanel } from "@/components/admin/import-panel";
import { buttonClass } from "@/components/ui/button";
import { PageHeader, Panel } from "@/components/ui/panel";
import { recalculate } from "@/lib/actions/admin";
import type { SearchParams } from "@/lib/view";

export const metadata = { title: "Data · Administration" };

const EXPORTS = [
  ["results.csv", "Results", "One row per participant in every result, including voided ones."],
  ["player-stats.csv", "Player statistics", "Career totals per player and game."],
  ["standings.csv", "Standings", "Current championship standings."],
  ["records.csv", "Records", "Every record entry with holders and dates."],
  ["full.json", "Complete data (JSON)", "Players, games, categories, rule versions, seasons, tournaments and all results. Use for backups."],
] as const;

export default async function AdminData({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="Data" />
      <Flash sp={sp} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Export">
          <ul className="flex flex-col gap-3">
            {EXPORTS.map(([file, label, desc]) => (
              <li key={file} className="flex items-center justify-between gap-3">
                <div><div className="text-[13px]">{label}</div><div className="text-xs text-fg-3">{desc}</div></div>
                <a href={`/api/export/${file}`} className={buttonClass("default", "sm")} download>Download</a>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Recalculate statistics">
          <p className="mb-3 text-[13px] text-fg-2">All pages already compute statistics live from results. Recalculating rebuilds the stored rating, record and milestone tables used for exports and audits. It is safe to run at any time.</p>
          <form action={recalculate}><button className={buttonClass("primary", "md")}>Recalculate now</button></form>
        </Panel>
        <Panel className="xl:col-span-2" title="Import historical results" note="CSV · validated before anything is written · duplicates are ignored">
          <ImportPanel />
        </Panel>
      </div>
    </>
  );
}
