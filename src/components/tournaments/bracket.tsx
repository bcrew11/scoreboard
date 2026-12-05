import { Check } from "lucide-react";
import type { TournamentState } from "@/lib/data/mappers";
import { BYE, type Bracket, type ResolvedMatch } from "@/lib/domain/tournaments";
import { AddResultButton } from "../entry/add-result-button";
import { cn } from "../ui/cn";

const BRACKET_LABEL: Record<Bracket, string> = { W: "Winners bracket", L: "Losers bracket", GF: "Grand final", RR: "Round robin" };

function roundLabel(bracket: Bracket, round: number, rounds: number) {
  if (bracket === "GF") return round === 1 ? "Grand final" : "Reset";
  if (bracket === "W" && round === rounds) return "Final";
  if (bracket === "W" && round === rounds - 1) return "Semifinals";
  return `Round ${round}`;
}

function MatchCard({ m, name, canEnter, categoryId, matchId, isAdmin }: { m: ResolvedMatch; name: (id: string) => string; canEnter: boolean; categoryId: string; matchId?: string; isAdmin: boolean }) {
  const label = (p: string | null) => (p === null ? "TBD" : p === BYE ? "Bye" : name(p));
  const row = (p: string | null, wins: number) => {
    const won = m.winner === p && p !== null && p !== BYE;
    return (
      <div className={cn("flex h-8 items-center justify-between gap-2 px-2.5 text-[13px]", won ? "font-medium text-fg" : p === null || p === BYE ? "text-fg-3" : "text-fg-2")}>
        <span className="flex min-w-0 items-center gap-1.5 truncate">{won && <Check size={12} aria-label="Winner" />}{label(p)}</span>
        {m.status !== "bye" && m.status !== "waiting" && <span className={cn("num", won && "text-accent")}>{wins}</span>}
      </div>
    );
  };
  if (m.status === "not_needed") return null;
  return (
    <div className="w-52 shrink-0">
      <div className={cn("divide-y divide-line overflow-hidden rounded-md border bg-surface", m.status === "ready" || m.status === "in_progress" ? "border-line-strong" : "border-line")}>
        {row(m.playerA, m.winsA)}
        {row(m.playerB, m.winsB)}
      </div>
      {canEnter && matchId && (m.status === "ready" || m.status === "in_progress") && m.playerA && m.playerB && (
        <div className="mt-1.5"><AddResultButton variant="default" label="Enter result" categoryId={categoryId} playerIds={[m.playerA, m.playerB]} tournamentMatchId={matchId} title={`${name(m.playerA)} vs ${name(m.playerB)}`} /></div>
      )}
      {isAdmin && m.staleResultIds.length > 0 && (
        <p className="mt-1 text-[11px] text-fg-2">{m.staleResultIds.length} linked result{m.staleResultIds.length === 1 ? "" : "s"} no longer match these players. Review in Administration → Results.</p>
      )}
    </div>
  );
}

export function BracketView({ state, name, canEnter, isAdmin }: { state: TournamentState; name: (id: string) => string; canEnter: boolean; isAdmin: boolean }) {
  const matches = [...state.resolved.values()];
  const brackets = (["W", "L", "GF"] as const).filter((b) => matches.some((m) => m.slot.bracket === b));
  return (
    <div className="flex flex-col gap-6">
      {brackets.map((b) => {
        const ms = matches.filter((m) => m.slot.bracket === b);
        const rounds = Math.max(...ms.map((m) => m.slot.round));
        return (
          <section key={b}>
            {brackets.length > 1 && <h3 className="label mb-3">{BRACKET_LABEL[b]}</h3>}
            <div className="-mx-4 overflow-x-auto px-4 pb-2">
              <div className="flex gap-6">
                {Array.from({ length: rounds }, (_, i) => i + 1).map((r) => (
                  <div key={r} className="flex flex-col">
                    <div className="mb-2 text-xs text-fg-3">{roundLabel(b, r, rounds)}</div>
                    <div className="flex flex-1 flex-col justify-around gap-3">
                      {ms.filter((m) => m.slot.round === r).sort((x, y) => x.slot.index - y.slot.index).map((m) => (
                        <MatchCard key={m.slot.key} m={m} name={name} canEnter={canEnter} isAdmin={isAdmin} categoryId={state.tournament.category_id} matchId={state.matchIdBySlot.get(m.slot.key)} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function RoundRobinView({ state, name, canEnter, isAdmin }: { state: TournamentState; name: (id: string) => string; canEnter: boolean; isAdmin: boolean }) {
  const matches = [...state.resolved.values()];
  const rounds = Math.max(0, ...matches.map((m) => m.slot.round));
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div>
        <h3 className="label mb-2">Standings</h3>
        <table className="w-full text-[13px]">
          <thead><tr className="border-b border-line text-left"><th className="label py-1.5 font-medium">#</th><th className="label py-1.5 font-medium">Player</th><th className="label py-1.5 text-right font-medium">W–L</th><th className="label py-1.5 text-right font-medium">Games</th></tr></thead>
          <tbody>
            {state.roundRobin?.map((r) => (
              <tr key={r.playerId} className="border-b border-line/60">
                <td className="num py-2 font-semibold">{r.rank}</td><td className="py-2">{name(r.playerId)}</td>
                <td className="num py-2 text-right">{r.wins}–{r.losses}</td><td className="num py-2 text-right text-fg-2">{r.gameWins}–{r.gameLosses}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-fg-3">Tiebreakers: match wins, head-to-head result, game differential, seed.</p>
      </div>
      <div>
        <h3 className="label mb-2">Schedule</h3>
        <div className="flex flex-col gap-4">
          {Array.from({ length: rounds }, (_, i) => i + 1).map((r) => (
            <div key={r}>
              <div className="mb-1.5 text-xs text-fg-3">Round {r}</div>
              <div className="flex flex-wrap gap-3">
                {matches.filter((m) => m.slot.round === r).map((m) => (
                  <MatchCard key={m.slot.key} m={m} name={name} canEnter={canEnter} isAdmin={isAdmin} categoryId={state.tournament.category_id} matchId={state.matchIdBySlot.get(m.slot.key)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
