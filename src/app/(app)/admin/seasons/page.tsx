import { ConfirmButton } from "@/components/admin/confirm-button";
import { Flash } from "@/components/admin/flash";
import { Badge } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/fields";
import { PageHeader, Panel } from "@/components/ui/panel";
import { closeSeason, reopenSeason, saveSeason } from "@/lib/actions/admin";
import { loadData } from "@/lib/data/load";
import { buildNames } from "@/lib/domain/engine";
import type { SearchParams } from "@/lib/view";

export const metadata = { title: "Seasons · Administration" };

const day = (iso: string, endExclusive = false) => new Date(Date.parse(iso) - (endExclusive ? 86_400_000 : 0)).toISOString().slice(0, 10);

function SeasonForm({ s, games }: { s?: { id: string; name: string; starts_at: string; ends_at: string; eligible_game_ids: string[] | null }; games: { id: string; name: string }[] }) {
  return (
    <form action={saveSeason} className="flex flex-col gap-3">
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="flex flex-wrap gap-2">
        <Input name="name" defaultValue={s?.name} placeholder="Fall 2026" required maxLength={60} className="w-44" aria-label="Season name" />
        <Input name="start" type="date" defaultValue={s ? day(s.starts_at) : ""} required className="w-40" aria-label="Start date" />
        <Input name="end" type="date" defaultValue={s ? day(s.ends_at, true) : ""} required className="w-40" aria-label="End date (inclusive)" />
      </div>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-fg-2">
        <legend className="mb-1 text-xs">Eligible games (none checked = all)</legend>
        {games.map((g) => <label key={g.id} className="flex items-center gap-1.5"><input type="checkbox" name="games" value={g.id} defaultChecked={s?.eligible_game_ids?.includes(g.id)} />{g.name}</label>)}
      </fieldset>
      <div><Button type="submit" size="sm" variant="primary">{s ? "Save season" : "Create season"}</Button></div>
    </form>
  );
}

export default async function AdminSeasons({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const { raw, dataset } = await loadData();
  const names = buildNames(dataset);
  const games = raw.games.map((g) => ({ id: g.id, name: g.name }));
  return (
    <>
      <PageHeader title="Seasons" description="Results belong to a season by the date they were played. Lifetime statistics are never reset." />
      <Flash sp={sp} />
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <Panel title="Seasons" bodyClassName="p-0">
          {raw.seasons.length === 0 && <p className="px-4 py-6 text-sm text-fg-2">No seasons yet.</p>}
          <ul className="divide-y divide-line">
            {[...raw.seasons].reverse().map((s) => (
              <li key={s.id} className="px-4 py-3">
                <details>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                    <span className="text-sm">{s.name} <Badge tone={s.status === "open" ? "accent" : "muted"}>{s.status === "open" ? "Open" : "Closed"}</Badge></span>
                    <span className="text-xs text-fg-3">{day(s.starts_at)} – {day(s.ends_at, true)}{s.champion_player_id && ` · Champion ${names.player(s.champion_player_id)}`}</span>
                  </summary>
                  <div className="mt-3 flex flex-col gap-3">
                    <SeasonForm s={s} games={games} />
                    <div className="flex gap-2">
                      {s.status === "open"
                        ? <form action={closeSeason}><input type="hidden" name="id" value={s.id} /><ConfirmButton variant="default" message={`Close ${s.name}? The current leader is recorded as champion.`}>Close season</ConfirmButton></form>
                        : <form action={reopenSeason}><input type="hidden" name="id" value={s.id} /><ConfirmButton variant="default" message={`Reopen ${s.name}? The recorded champion is cleared.`}>Reopen</ConfirmButton></form>}
                    </div>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="New season"><SeasonForm games={games} /></Panel>
      </div>
    </>
  );
}
