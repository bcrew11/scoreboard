import { ConfirmButton } from "@/components/admin/confirm-button";
import { Flash } from "@/components/admin/flash";
import { Badge } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/fields";
import { PageHeader, Panel } from "@/components/ui/panel";
import { approveAccount, createPlayer, inviteUser, rejectAccount, setPlayerArchived, updateAccount, updatePlayer } from "@/lib/actions/admin";
import { loadData } from "@/lib/data/load";
import { requireAdmin } from "@/lib/data/viewer";
import { createClient } from "@/lib/supabase/server";
import type { SearchParams } from "@/lib/view";

export const metadata = { title: "Players · Administration" };

export default async function AdminPlayers({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await requireAdmin();
  const sp = await searchParams;
  const { raw } = await loadData();
  const supabase = await createClient();
  const [{ data: profiles }, { data: invites }] = await Promise.all([
    supabase.from("profiles").select("user_id, email, role, is_active, player_id, created_at, approval_status, requested_name").order("created_at"),
    supabase.from("invitations").select("id, email, role, player_id, expires_at, accepted_at").is("accepted_at", null).order("created_at", { ascending: false }),
  ]);
  const players = raw.players;
  const pname = (id: string | null) => players.find((p) => p.id === id)?.display_name ?? "—";
  const sel = "h-8 rounded-md border border-line bg-bg-2 px-2 text-[13px]";
  return (
    <>
      <PageHeader title="Players and accounts" />
      <Flash sp={sp} />
      {(profiles ?? []).some((u) => u.approval_status === "pending") && (
        <Panel className="mb-4" title="Waiting for approval" note="People who created an account from the sign-in page" bodyClassName="p-0">
          <ul className="divide-y divide-line">
            {(profiles ?? []).filter((u) => u.approval_status === "pending").map((u) => (
              <li key={u.user_id} className="px-4 py-3">
                <div className="mb-2 text-[13px]"><span className="font-medium">{u.requested_name ?? "No name given"}</span> <span className="text-fg-3">· {u.email} · signed up {new Date(u.created_at).toLocaleDateString()}</span></div>
                <div className="flex flex-wrap items-center gap-2">
                  <form action={approveAccount} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="user" value={u.user_id} />
                    <select name="player" defaultValue="new" aria-label="Player profile" className={sel}>
                      <option value="new">New player profile</option>
                      {players.filter((p) => !p.archived_at && !(profiles ?? []).some((x) => x.player_id === p.id)).map((p) => <option key={p.id} value={p.id}>Link to {p.display_name}</option>)}
                    </select>
                    <Input name="name" defaultValue={u.requested_name ?? ""} aria-label="Display name for a new profile" className="h-8 w-36" maxLength={40} />
                    <select name="role" defaultValue="player" aria-label="Role" className={sel}><option value="player">Player</option><option value="admin">Administrator</option><option value="guest">Viewer only</option></select>
                    <Button type="submit" size="sm" variant="primary">Approve</Button>
                  </form>
                  <form action={rejectAccount}><input type="hidden" name="user" value={u.user_id} /><ConfirmButton message={`Decline ${u.email}? They will not be able to record results.`}>Decline</ConfirmButton></form>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Players" note="Competitive profiles. Archived players keep their history." bodyClassName="p-0">
          <ul className="divide-y divide-line">
            {players.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                <form action={updatePlayer} className="flex flex-1 flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={p.id} />
                  <Input name="name" defaultValue={p.display_name} aria-label="Display name" className="h-8 w-36" />
                  <Input name="slug" defaultValue={p.slug} aria-label="URL slug" className="mono h-8 w-28 text-xs" />
                  <Input name="joined" type="date" defaultValue={p.joined_at} aria-label="Join date" className="h-8 w-36" />
                  <Button type="submit" size="sm">Save</Button>
                </form>
                <form action={setPlayerArchived}>
                  <input type="hidden" name="id" value={p.id} /><input type="hidden" name="archived" value={p.archived_at ? "0" : "1"} />
                  {p.archived_at ? <Button type="submit" size="sm" variant="ghost">Restore</Button> : <ConfirmButton message={`Archive ${p.display_name}? Their results and records remain in history.`}>Archive</ConfirmButton>}
                </form>
              </li>
            ))}
          </ul>
          <form action={createPlayer} className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
            <Input name="name" placeholder="Display name" required maxLength={40} className="h-8 w-40" />
            <Input name="joined" type="date" aria-label="Join date" className="h-8 w-36" />
            <Button type="submit" size="sm" variant="primary">Add player</Button>
          </form>
        </Panel>

        <Panel title="Accounts" note="Sign-in accounts and permission levels" bodyClassName="p-0">
          <ul className="divide-y divide-line">
            {(profiles ?? []).filter((u) => u.approval_status !== "pending").map((u) => (
              <li key={u.user_id} className="px-4 py-2.5">
                <form action={updateAccount} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="user" value={u.user_id} />
                  <span className="min-w-0 flex-1 truncate text-[13px]">{u.email}{u.user_id === viewer.userId && <Badge tone="muted" className="ml-2">You</Badge>}{u.approval_status === "rejected" && <Badge tone="muted" className="ml-2">Declined</Badge>}</span>
                  <select name="role" defaultValue={u.role} aria-label="Role" className={sel} disabled={u.user_id === viewer.userId}><option value="guest">Guest</option><option value="player">Player</option><option value="admin">Administrator</option></select>
                  <select name="player" defaultValue={u.player_id ?? ""} aria-label="Linked player" className={sel} disabled={u.user_id === viewer.userId}><option value="">No player</option>{players.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select>
                  <select name="active" defaultValue={u.is_active ? "1" : "0"} aria-label="Status" className={sel} disabled={u.user_id === viewer.userId}><option value="1">Active</option><option value="0">Deactivated</option></select>
                  {u.user_id !== viewer.userId && <ConfirmButton variant="default" message="Change this account's permissions?">Update</ConfirmButton>}
                </form>
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-4 py-3">
            <div className="label mb-2">Invite</div>
            <form action={inviteUser} className="flex flex-wrap items-center gap-2">
              <Input name="email" type="email" placeholder="email@example.com" required className="h-8 w-56" />
              <select name="role" defaultValue="player" aria-label="Role" className={sel}><option value="player">Player</option><option value="guest">Guest</option><option value="admin">Administrator</option></select>
              <select name="player" aria-label="Link to player" className={sel}><option value="">No player</option>{players.filter((p) => !p.archived_at).map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select>
              <Button type="submit" size="sm" variant="primary">Send invitation</Button>
            </form>
            {(invites ?? []).length > 0 && (
              <ul className="mt-3 flex flex-col gap-1 text-xs text-fg-2">
                {invites!.map((i) => <li key={i.id}>{i.email} · {i.role} · {pname(i.player_id)} · expires {new Date(i.expires_at).toLocaleDateString()}</li>)}
              </ul>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}
