import { requestNow } from "@/lib/time";
import Link from "next/link";
import { AddResultProvider, type EntryData } from "@/components/entry/add-result-context";
import { BottomNav } from "@/components/layout/bottom-nav";
import { RealtimeRefresher } from "@/components/layout/realtime";
import { Sidebar } from "@/components/layout/sidebar";
import { loadData } from "@/lib/data/load";
import { parseStoredRules } from "@/lib/data/mappers";
import { requireViewer } from "@/lib/data/viewer";
import { formatTime } from "@/lib/domain/format";
import { buildNames } from "@/lib/domain/engine";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  let entry: EntryData | null = null;
  if (viewer.isMember) {
    const { dataset, raw } = await loadData();
    const names = buildNames(dataset);
    const activeGames = dataset.games.filter((g) => !g.archived);
    const since = requestNow() - 12 * 3600_000;
    const recordBests: Record<string, number | null> = {};
    for (const c of raw.categories) {
      const v = raw.versions.find((x) => x.category_id === c.id && x.version === c.current_version);
      const rules = v ? parseStoredRules(v.rules) : null;
      if (!rules?.requireRecordProof) continue;
      const values = dataset.results
        .filter((r) => r.categoryId === c.id && r.status === "official")
        .map((r) => (rules.format === "fastest_time" ? r.participants[0]?.timeMs : r.participants[0]?.score))
        .filter((x): x is number => x != null);
      recordBests[c.id] = values.length ? (rules.format === "highest_score" ? Math.max(...values) : Math.min(...values)) : null;
    }
    entry = {
      userId: viewer.userId,
      recordBests,
      verificationMode: viewer.settings.verificationMode,
      myPlayerId: viewer.playerId,
      players: dataset.players.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.displayName, avatarUrl: p.avatarUrl ?? null })),
      games: activeGames.map((g) => ({
        id: g.id,
        name: g.name,
        categories: dataset.categories
          .filter((c) => c.gameId === g.id && !c.archived)
          .map((c) => {
            const row = raw.categories.find((x) => x.id === c.id)!;
            const v = raw.versions.find((x) => x.category_id === c.id && x.version === row.current_version);
            return v ? { id: c.id, gameId: g.id, slug: c.slug, name: c.name, rules: parseStoredRules(v.rules), group: c.groupLabel ?? null, groupOrder: c.groupOrder ?? 0 } : null;
          })
          .filter((c): c is NonNullable<typeof c> => c !== null),
      })),
      linkable: dataset.results
        .filter((r) => r.status === "official" && !r.parentResultId && Date.parse(r.playedAt) > since && r.rules.format === "multiplayer_placement"
          && raw.results.find((x) => x.id === r.id)?.submitted_by === viewer.userId)
        .filter((r) => !dataset.results.some((o) => o.parentResultId === r.id))
        .slice(-24)
        .map((r) => ({
          id: r.id, gameId: r.gameId, categoryId: r.categoryId, playerIds: r.participants.map((p) => p.playerId),
          label: `${names.category(r.categoryId)} · ${new Date(r.playedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: viewer.settings.timezone })} · ${[...r.participants].sort((a, b) => (a.placement ?? 0) - (b.placement ?? 0)).map((p) => names.player(p.playerId)).join(", ")}${r.participants[0]?.timeMs ? " " + formatTime(r.participants[0].timeMs) : ""}`,
        })),
    };
  }
  return (
    <AddResultProvider data={entry}>
      <div className="flex min-h-dvh">
        <Sidebar isAdmin={viewer.isAdmin} isMember={viewer.isMember} signedIn={viewer.signedIn} />
        <main className="safe-top min-w-0 flex-1 pb-[calc(env(safe-area-inset-bottom)+88px)] md:pb-10">
          {viewer.signedIn && viewer.approvalStatus === "pending" && (
            <div className="border-b border-line bg-bg-2 px-4 py-2 text-[13px] text-fg-2 md:px-8">
              Your account is waiting for approval. You can look around; recording results unlocks once an administrator approves you.
            </div>
          )}
          {!viewer.signedIn && (
            <div className="flex items-center justify-between gap-3 border-b border-line bg-bg-2 px-4 py-2 text-[13px] text-fg-2 md:px-8">
              <span>Viewing as a visitor. Sign in to record results.</span>
              <Link href="/login" className="shrink-0 font-medium text-fg hover:text-accent">Sign in</Link>
            </div>
          )}
          <div className="mx-auto w-full max-w-[1440px] px-4 pt-5 md:px-8 md:pt-8">{children}</div>
        </main>
      </div>
      <BottomNav isMember={viewer.isMember} />
      <RealtimeRefresher />
    </AddResultProvider>
  );
}
