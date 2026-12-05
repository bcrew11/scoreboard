import { notFound } from "next/navigation";
import { BracketView, RoundRobinView } from "@/components/tournaments/bracket";
import { TournamentControls } from "@/components/tournaments/tournament-admin";
import { Badge } from "@/components/ui/bits";
import { PageHeader, Panel } from "@/components/ui/panel";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildNames } from "@/lib/domain/engine";
import { ordinal } from "@/lib/domain/format";

export default async function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const { dataset: d, tournaments } = await loadData();
  const state = tournaments.find((t) => t.tournament.id === id);
  if (!state) notFound();
  const names = buildNames(d);
  const t = state.tournament;
  const canEnter = viewer.isMember && t.status === "active";
  return (
    <>
      <PageHeader title={t.name}
        description={<>{names.game(d.categories.find((c) => c.id === t.category_id)?.gameId ?? "")} · {names.category(t.category_id)} · {t.best_of > 1 ? `Best of ${t.best_of}` : "Single games"} · {t.counts_for_career ? "Counts toward careers" : "Does not count toward careers"}</>}
        actions={<>{viewer.isAdmin && <TournamentControls id={t.id} status={t.status} champion={state.champion} />}<Badge tone={t.status === "active" ? "accent" : "muted"}>{t.status === "draft" ? "Not started" : t.status === "active" ? "In progress" : t.status === "complete" ? "Complete" : "Cancelled"}</Badge></>} />
      {t.match_rules && <p className="-mt-3 mb-4 text-sm text-fg-2">{t.match_rules}</p>}
      <div className="grid gap-4 xl:grid-cols-[1fr_260px]">
        <Panel title={t.format === "round_robin" ? "Round robin" : "Bracket"}>
          {t.format === "round_robin" ? <RoundRobinView state={state} name={names.player} canEnter={canEnter} isAdmin={viewer.isAdmin} /> : <BracketView state={state} name={names.player} canEnter={canEnter} isAdmin={viewer.isAdmin} />}
        </Panel>
        <div className="flex flex-col gap-4">
          <Panel title="Standings">
            <ol className="flex flex-col gap-2 text-[13px]">
              {state.placements.map((p) => <li key={p.playerId} className="flex justify-between"><span>{names.player(p.playerId)}</span><span className="num text-fg-2">{p.place ? ordinal(p.place) : "Active"}</span></li>)}
            </ol>
            {state.champion && <p className="mt-3 border-t border-line pt-3 text-[13px]">Champion: <span className="font-medium text-accent">{names.player(state.champion)}</span></p>}
          </Panel>
          <Panel title="Seeds">
            <ol className="flex flex-col gap-1.5 text-[13px]">{[...state.seeds.entries()].sort((a, b) => a[0] - b[0]).map(([s, p]) => <li key={s} className="flex gap-3"><span className="num w-5 text-fg-3">{s}</span>{names.player(p)}</li>)}</ol>
            <p className="mt-2 text-xs text-fg-3">Seeding: {t.seeding_method}</p>
          </Panel>
        </div>
      </div>
    </>
  );
}
