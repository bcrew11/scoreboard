import Link from "next/link";
import { Avatar, FormDots } from "@/components/ui/bits";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { formatNumber, formatPct, formatRecord } from "@/lib/domain/format";
import { playerStats } from "@/lib/domain/stats";

export const metadata = { title: "Players" };

export default async function PlayersPage() {
  await requireViewer();
  const { dataset: d } = await loadData();
  const snap = buildSnapshot(d);
  const rank = new Map(snap.standings.map((r) => [r.playerId, r]));
  const active = d.players.filter((p) => !p.archived);
  const archived = d.players.filter((p) => p.archived);
  return (
    <>
      <PageHeader title="Players" />
      {active.length === 0 ? <Panel><EmptyState title="No players">An administrator can add players in Administration.</EmptyState></Panel> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {active.sort((a, b) => (rank.get(a.id)?.rank ?? 99) - (rank.get(b.id)?.rank ?? 99)).map((p) => {
            const s = playerStats(snap.allContests, p.id);
            const st = rank.get(p.id);
            return (
              <Link key={p.id} href={`/players/${p.slug}`} className="group flex items-center gap-4 rounded-lg border border-line bg-surface p-4 hover:border-line-strong">
                <Avatar name={p.displayName} url={p.avatarUrl} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium group-hover:text-accent">{p.displayName}</span>
                    <span className="num text-sm text-fg-2">{st?.rank ? `#${st.rank}` : "—"}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-fg-2">
                    <span className="num">{formatRecord(s.wins, s.losses, s.draws)} · {formatPct(s.winPct, 0)} · {formatNumber(s.contests + s.attempts)} played</span>
                    <FormDots outcomes={s.recentForm.slice(-3)} />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {archived.length > 0 && (
        <p className="mt-6 text-xs text-fg-3">Archived: {archived.map((p, i) => <span key={p.id}>{i > 0 && ", "}<Link href={`/players/${p.slug}`} className="hover:text-fg">{p.displayName}</Link></span>)}</p>
      )}
    </>
  );
}
