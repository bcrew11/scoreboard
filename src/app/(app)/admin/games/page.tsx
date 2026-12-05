import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { Flash } from "@/components/admin/flash";
import { Badge } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/fields";
import { PageHeader, Panel } from "@/components/ui/panel";
import { deleteGame, moveGame, saveGame, setGameArchived } from "@/lib/actions/admin";
import { loadData } from "@/lib/data/load";
import type { SearchParams } from "@/lib/view";

export const metadata = { title: "Games · Administration" };

export default async function AdminGames({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const { raw, dataset: d } = await loadData();
  return (
    <>
      <PageHeader title="Games and categories" />
      <Flash sp={sp} />
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Panel title="Games" bodyClassName="p-0">
          <ul className="divide-y divide-line">
            {raw.games.map((g, i) => {
              const results = d.results.filter((r) => r.gameId === g.id).length;
              return (
                <li key={g.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="flex flex-col">
                    <form action={moveGame}><input type="hidden" name="id" value={g.id} /><input type="hidden" name="dir" value="up" /><button aria-label={`Move ${g.name} up`} disabled={i === 0} className="text-fg-3 hover:text-fg disabled:opacity-30"><ChevronUp size={14} /></button></form>
                    <form action={moveGame}><input type="hidden" name="id" value={g.id} /><input type="hidden" name="dir" value="down" /><button aria-label={`Move ${g.name} down`} disabled={i === raw.games.length - 1} className="text-fg-3 hover:text-fg disabled:opacity-30"><ChevronDown size={14} /></button></form>
                  </div>
                  <Link href={`/admin/games/${g.id}`} className="min-w-0 flex-1 hover:text-accent">
                    <div className="truncate text-sm">{g.name} {g.archived_at && <Badge tone="muted">Archived</Badge>} {!g.include_in_overall && <Badge tone="muted">Excluded from championship</Badge>}</div>
                    <div className="text-xs text-fg-3">{raw.categories.filter((c) => c.game_id === g.id).length} categories · {results} results · weight {Number(g.weight)}</div>
                  </Link>
                  <form action={setGameArchived}><input type="hidden" name="id" value={g.id} /><input type="hidden" name="archived" value={g.archived_at ? "0" : "1"} />
                    {g.archived_at ? <Button type="submit" size="sm" variant="ghost">Restore</Button> : <ConfirmButton variant="ghost" message={`Archive ${g.name}? It disappears from entry; history is kept.`}>Archive</ConfirmButton>}
                  </form>
                  {results === 0 && <form action={deleteGame}><input type="hidden" name="id" value={g.id} /><ConfirmButton message={`Permanently remove ${g.name} and its categories? This cannot be undone.`}>Remove</ConfirmButton></form>}
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title="New game">
          <form action={saveGame} className="flex flex-col gap-3">
            <Input name="name" placeholder="Name" required maxLength={60} />
            <Input name="description" placeholder="Description (optional)" maxLength={500} />
            <Input name="icon" placeholder="Icon name (optional, Lucide)" maxLength={40} />
            <label className="flex items-center gap-2 text-[13px] text-fg-2">Championship weight <Input name="weight" defaultValue="1" inputMode="decimal" className="h-8 w-20" /></label>
            <Checkbox name="include" defaultChecked label="Include in overall standings" />
            <Button type="submit" variant="primary">Create game</Button>
          </form>
        </Panel>
      </div>
    </>
  );
}
