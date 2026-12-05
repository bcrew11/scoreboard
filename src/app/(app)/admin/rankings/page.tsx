import Link from "next/link";
import { Flash } from "@/components/admin/flash";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel } from "@/components/ui/panel";
import { saveChampionship } from "@/lib/actions/admin";
import { loadData } from "@/lib/data/load";
import { requireAdmin } from "@/lib/data/viewer";
import type { SearchParams } from "@/lib/view";

export const metadata = { title: "Rankings · Administration" };

export default async function AdminRankings({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireAdmin();
  const sp = await searchParams;
  const { raw } = await loadData();
  const c = viewer.settings.championship;
  const num = "h-8 w-20 rounded-md border border-line bg-bg-2 px-2 text-[13px] num";
  return (
    <>
      <PageHeader title="Rankings" description="Championship standings are recalculated from results whenever these change." />
      <Flash sp={sp} />
      <form action={saveChampionship} className="grid gap-4 xl:grid-cols-2">
        <Panel title="Eligibility">
          <div className="flex flex-col gap-3 text-[13px] text-fg-2">
            <label className="flex items-center justify-between gap-3">Minimum contests or attempts for a game to count<input name="minContestsPerGame" defaultValue={c.minContestsPerGame} className={num} /></label>
            <label className="flex items-center justify-between gap-3">Minimum eligible games to be ranked<input name="minGames" defaultValue={c.minGames} className={num} /></label>
            <label className="flex items-center justify-between gap-3">Minimum categories entered (individual-performance games)<input name="minCategoriesPerGame" defaultValue={c.minCategoriesPerGame} className={num} /></label>
            <p className="text-xs text-fg-3">Tiebreakers: more eligible games, then more contests. Rating parameters (K-factor, provisional period) are set per category under Games.</p>
          </div>
        </Panel>
        <Panel title="Game weights" note="Default 1. Set 0 or uncheck to exclude.">
          <ul className="flex flex-col gap-2 text-[13px]">
            {raw.games.filter((g) => !g.archived_at).map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3">
                <input type="hidden" name="allGames" value={g.id} />
                <label className="flex items-center gap-2"><input type="checkbox" name="eligible" value={g.id} defaultChecked={!c.eligibleGameIds || c.eligibleGameIds.includes(g.id)} />{g.name}{!g.include_in_overall && <span className="text-xs text-fg-3">(excluded in game settings)</span>}</label>
                <input name={`w:${g.id}`} defaultValue={c.weights?.[g.id] ?? Number(g.weight)} aria-label={`${g.name} weight`} className={num} />
              </li>
            ))}
          </ul>
        </Panel>
        <div className="flex gap-3 xl:col-span-2"><Button type="submit" variant="primary">Save</Button><Link href="/standings" className="self-center text-[13px] text-fg-2 hover:text-fg">View standings and methodology</Link></div>
      </form>
    </>
  );
}
