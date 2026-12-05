import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { Flash } from "@/components/admin/flash";
import { RulesFields } from "@/components/admin/rules-fields";
import { Badge } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/fields";
import { PageHeader, Panel } from "@/components/ui/panel";
import { createCategory, deleteCategory, saveGame, setCategoryArchived, updateCategoryRules } from "@/lib/actions/admin";
import { loadData } from "@/lib/data/load";
import { parseStoredRules } from "@/lib/data/mappers";
import { FORMAT_LABELS } from "@/lib/domain/rules";
import type { SearchParams } from "@/lib/view";

export default async function AdminGame({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const { raw, dataset: d } = await loadData();
  const g = raw.games.find((x) => x.id === id);
  if (!g) notFound();
  const cats = raw.categories.filter((c) => c.game_id === id)
    .sort((a, b) => (b.group_order ?? 0) - (a.group_order ?? 0) || a.display_order - b.display_order);
  return (
    <>
      <PageHeader title={g.name} />
      <Flash sp={sp} />
      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <div className="flex flex-col gap-4">
          <Panel title="Game">
            <form action={saveGame} className="flex flex-col gap-3">
              <input type="hidden" name="id" value={g.id} />
              <Input name="name" defaultValue={g.name} required maxLength={60} aria-label="Name" />
              <Input name="description" defaultValue={g.description ?? ""} placeholder="Description" maxLength={500} aria-label="Description" />
              <Input name="icon" defaultValue={g.icon ?? ""} placeholder="Icon" maxLength={40} aria-label="Icon" />
              <label className="flex items-center gap-2 text-[13px] text-fg-2">Championship weight <Input name="weight" defaultValue={String(g.weight)} inputMode="decimal" className="h-8 w-20" /></label>
              <Checkbox name="include" defaultChecked={g.include_in_overall} label="Include in overall standings" />
              <Button type="submit" variant="primary">Save game</Button>
            </form>
          </Panel>
          <Panel title="New category">
            <form action={createCategory} className="flex flex-col gap-3">
              <input type="hidden" name="game" value={g.id} />
              <Input name="name" placeholder="Name, e.g. a track" required maxLength={60} />
              <Input name="description" placeholder="Description (optional)" maxLength={500} />
              <RulesFields defaults={{ requireRecordProof: g.slug === "trackmania" }} />
              <Button type="submit" variant="primary">Create category</Button>
            </form>
          </Panel>
        </div>
        <Panel title="Categories" bodyClassName="p-0">
          {cats.length === 0 && <p className="px-4 py-6 text-sm text-fg-2">No categories yet. Create one to start entering results.</p>}
          <ul className="divide-y divide-line">
            {cats.map((c) => {
              const versions = raw.versions.filter((v) => v.category_id === c.id).sort((a, b) => b.version - a.version);
              const rules = parseStoredRules(versions[0]!.rules);
              const count = d.results.filter((r) => r.categoryId === c.id).length;
              return (
                <li key={c.id}>
                  <details>
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 hover:bg-hover/50">
                      <div><div className="text-sm">{c.name} {c.archived_at && <Badge tone="muted">Archived</Badge>}</div><div className="text-xs text-fg-3">{FORMAT_LABELS[rules.format]} · rules v{c.current_version} · {count} results</div></div>
                      <span className="text-xs text-fg-2">Edit</span>
                    </summary>
                    <div className="border-t border-line bg-bg-2/40 px-4 py-4">
                      <form action={updateCategoryRules} className="flex flex-col gap-3">
                        <input type="hidden" name="id" value={c.id} /><input type="hidden" name="game" value={g.id} />
                        <div className="flex flex-wrap gap-2"><Input name="name" defaultValue={c.name} aria-label="Category name" className="w-56" /><Input name="description" defaultValue={c.description ?? ""} placeholder="Description" aria-label="Description" className="w-72" /></div>
                        <RulesFields rules={rules} />
                        <p className="text-xs text-fg-3">Saving creates rules v{c.current_version + 1}. The {count} existing result{count === 1 ? "" : "s"} keep the version they were recorded under.</p>
                        <div><ConfirmButton variant="primary" size="md" message="Save these rules as a new version?">Save as new version</ConfirmButton></div>
                      </form>
                      <div className="mt-4 flex gap-2 border-t border-line pt-3">
                        <form action={setCategoryArchived}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="game" value={g.id} /><input type="hidden" name="archived" value={c.archived_at ? "0" : "1"} />
                          <Button type="submit" size="sm">{c.archived_at ? "Restore category" : "Archive category"}</Button></form>
                        {count === 0 && <form action={deleteCategory}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="game" value={g.id} /><ConfirmButton message={`Permanently remove ${c.name}?`}>Remove</ConfirmButton></form>}
                      </div>
                      {versions.length > 1 && <p className="mt-3 text-xs text-fg-3">Versions: {versions.map((v) => `v${v.version} (${new Date(v.effective_from).toLocaleDateString()})`).join(", ")}</p>}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </>
  );
}
