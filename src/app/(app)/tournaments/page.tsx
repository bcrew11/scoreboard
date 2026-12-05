import Link from "next/link";
import { CreateTournament } from "@/components/tournaments/tournament-admin";
import { Badge } from "@/components/ui/bits";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildNames } from "@/lib/domain/engine";
import { formatDate } from "@/lib/domain/format";
import { isSoloFormat } from "@/lib/domain/rules";

export const metadata = { title: "Tournaments" };

const FORMAT = { single_elimination: "Single elimination", double_elimination: "Double elimination", round_robin: "Round robin" } as const;
const STATUS = { draft: "Not started", active: "In progress", complete: "Complete", cancelled: "Cancelled" } as Record<string, string>;

export default async function TournamentsPage() {
  const viewer = await requireViewer();
  const { dataset: d, tournaments } = await loadData();
  const names = buildNames(d);
  const versusCats = d.categories.filter((c) => !c.archived).map((c) => {
    const rules = d.results.find((r) => r.categoryId === c.id)?.rules;
    return { id: c.id, label: `${names.game(c.gameId)} · ${c.name}`, versus: rules ? !isSoloFormat(rules.format) : true };
  });
  const champions = tournaments.filter((t) => t.tournament.status === "complete" && t.champion);
  return (
    <>
      <PageHeader title="Tournaments" actions={viewer.isAdmin && <CreateTournament categories={versusCats} players={d.players.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.displayName }))} />} />
      <div className="grid gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-8" title="All tournaments" bodyClassName="p-0">
          {tournaments.length === 0 ? <EmptyState title="No tournaments yet">{viewer.isAdmin ? "Create one with New tournament." : "An administrator can create a tournament."}</EmptyState> : (
            <ul className="divide-y divide-line">
              {tournaments.map((t) => (
                <li key={t.tournament.id}>
                  <Link href={`/tournaments/${t.tournament.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-hover/60">
                    <div className="min-w-0">
                      <div className="truncate text-sm">{t.tournament.name}</div>
                      <div className="text-xs text-fg-3">{names.game(d.categories.find((c) => c.id === t.tournament.category_id)?.gameId ?? "")} · {names.category(t.tournament.category_id)} · {FORMAT[t.tournament.format]} · {t.seeds.size} players</div>
                    </div>
                    <div className="shrink-0 text-right text-xs">
                      <Badge tone={t.tournament.status === "active" ? "accent" : "muted"}>{STATUS[t.tournament.status]}</Badge>
                      {t.champion && t.tournament.status === "complete" && <div className="mt-1 text-fg-2">{names.player(t.champion)}</div>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel className="lg:col-span-4" title="Champions">
          {champions.length ? (
            <ul className="flex flex-col gap-2 text-[13px]">
              {champions.map((t) => <li key={t.tournament.id} className="flex justify-between gap-2"><span className="truncate">{names.player(t.champion!)}</span><span className="truncate text-fg-3">{t.tournament.name} · {formatDate(t.tournament.completed_at ?? t.tournament.created_at, viewer.settings.timezone)}</span></li>)}
            </ul>
          ) : <EmptyState title="No champions yet" />}
        </Panel>
      </div>
    </>
  );
}
