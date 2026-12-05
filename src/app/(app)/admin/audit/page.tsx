import { PageHeader, Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty";
import { requireAdmin } from "@/lib/data/viewer";
import { formatDate } from "@/lib/domain/format";
import { createClient } from "@/lib/supabase/server";
import { one, type SearchParams } from "@/lib/view";

export const metadata = { title: "Audit log · Administration" };

export default async function AuditPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const entity = one(sp.entity);
  let query = supabase.from("audit_log").select("id, actor, action, entity, entity_id, before, after, at").order("at", { ascending: false }).limit(200);
  if (entity) query = query.eq("entity", entity);
  const [{ data }, { data: profiles }] = await Promise.all([query, supabase.from("profiles").select("user_id, email")]);
  const who = (id: string | null) => (id ? profiles?.find((p) => p.user_id === id)?.email ?? id.slice(0, 8) : "System");
  const changed = (b: Record<string, unknown> | null, a: Record<string, unknown> | null) =>
    !b || !a ? [] : Object.keys(a).filter((k) => !["updated_at", "revision"].includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  return (
    <>
      <PageHeader title="Audit log" description="Latest 200 changes">
        <form className="flex gap-2"><select name="entity" defaultValue={entity ?? ""} className="h-8 rounded-md border border-line bg-surface px-2 text-[13px]" aria-label="Entity">
          <option value="">Everything</option>{["results", "players", "profiles", "games", "categories", "category_rule_versions", "seasons", "tournaments", "app_settings", "invitations", "derived_caches"].map((e) => <option key={e}>{e}</option>)}
        </select><button className="h-8 rounded-md border border-line px-2.5 text-[13px] text-fg-2">Filter</button></form>
      </PageHeader>
      <Panel bodyClassName="p-0">
        {!data?.length ? <EmptyState title="No entries" /> : (
          <ul className="divide-y divide-line">
            {data.map((e) => (
              <li key={e.id} className="px-4 py-2.5 text-[13px]">
                <details>
                  <summary className="flex cursor-pointer list-none flex-wrap justify-between gap-2">
                    <span><span className="text-fg">{e.action}</span> <span className="text-fg-2">{e.entity}</span> <span className="mono text-xs text-fg-3">{String(e.entity_id ?? "").slice(0, 8)}</span>
                      {changed(e.before, e.after).length > 0 && <span className="text-xs text-fg-3"> · {changed(e.before, e.after).join(", ")}</span>}</span>
                    <span className="text-xs text-fg-3">{who(e.actor)} · {formatDate(e.at, viewer.settings.timezone, true)}</span>
                  </summary>
                  <pre className="mono mt-2 max-h-72 overflow-auto rounded border border-line bg-bg-2 p-2 text-[11px] text-fg-2">{JSON.stringify({ before: e.before, after: e.after }, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
