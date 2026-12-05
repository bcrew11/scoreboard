"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { adminUpdateResult } from "@/lib/actions/results";
import { formatTime, parseTime } from "@/lib/domain/format";
import type { CategoryRules } from "@/lib/domain/rules";
import { Button } from "../ui/button";
import { Input } from "../ui/fields";

interface P { playerId: string; teamIndex: number | null; placement: number | null; absolutePosition: number | null; score: number | null; timeMs: number | null }
interface T { teamIndex: number; placement: number | null; score: number | null }

/** Administrator correction form. Every field is re-validated by the shared domain rules on save. */
export function EditResultForm({ id, rules, participants, teams, playedAt, notes, players }: {
  id: string; rules: CategoryRules; participants: P[]; teams: T[]; playedAt: string; notes: string | null; players: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState(participants);
  const [tRows, setTRows] = useState(teams);
  const [when, setWhen] = useState(new Date(Date.parse(playedAt) - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  const [note, setNote] = useState(notes ?? "");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const n = (v: string) => (v.trim() === "" ? null : Number(v));
  const upd = (i: number, patch: Partial<P>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const cell = "h-8 w-20 rounded-md border border-line bg-bg-2 px-2 text-[13px] num";
  const save = () => start(async () => {
    const res = await adminUpdateResult({
      resultId: id, playedAt: new Date(when).toISOString(), notes: note || undefined, reason,
      participants: rows.map((r) => ({ playerId: r.playerId, teamIndex: r.teamIndex, placement: rules.format === "team" ? null : r.placement, absolutePosition: r.absolutePosition, score: r.score, timeMs: r.timeMs })),
      teams: tRows,
    });
    setMsg(res.ok ? "Saved. Statistics have been rebuilt." : res.error);
    if (res.ok) router.refresh();
  });
  return (
    <div className="flex flex-col gap-3">
      <table className="text-[13px]">
        <thead><tr className="text-left"><th className="label pb-1 font-medium">Player</th>{rules.format === "team" && <th className="label pb-1 font-medium">Team</th>}{rules.format !== "team" && <th className="label pb-1 font-medium">Place</th>}<th className="label pb-1 font-medium">In-game</th><th className="label pb-1 font-medium">Score</th><th className="label pb-1 font-medium">Time</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="py-1 pr-2"><select value={r.playerId} onChange={(e) => upd(i, { playerId: e.target.value })} className="h-8 rounded-md border border-line bg-bg-2 px-2">{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
              {rules.format === "team" && <td className="py-1 pr-2"><input aria-label="Team" className={cell} value={r.teamIndex ?? ""} onChange={(e) => upd(i, { teamIndex: n(e.target.value) })} /></td>}
              {rules.format !== "team" && <td className="py-1 pr-2"><input aria-label="Placement" className={cell} value={r.placement ?? ""} onChange={(e) => upd(i, { placement: n(e.target.value) })} /></td>}
              <td className="py-1 pr-2"><input aria-label="In-game position" className={cell} value={r.absolutePosition ?? ""} onChange={(e) => upd(i, { absolutePosition: n(e.target.value) })} /></td>
              <td className="py-1 pr-2"><input aria-label="Score" className={cell} value={r.score ?? ""} onChange={(e) => upd(i, { score: n(e.target.value) })} /></td>
              <td className="py-1"><input aria-label="Time" className={`${cell} w-28`} defaultValue={r.timeMs != null ? formatTime(r.timeMs) : ""} onChange={(e) => upd(i, { timeMs: e.target.value ? parseTime(e.target.value) : null })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {rules.format === "team" && (
        <div className="flex flex-wrap gap-3 text-[13px]">
          {tRows.map((t, i) => (
            <label key={t.teamIndex} className="flex items-center gap-2">Team {String.fromCharCode(65 + t.teamIndex)} score
              <input className={cell} value={t.score ?? ""} onChange={(e) => setTRows((x) => x.map((y, j) => (j === i ? { ...y, score: n(e.target.value) } : y)))} />
              place<input className={cell} value={t.placement ?? ""} onChange={(e) => setTRows((x) => x.map((y, j) => (j === i ? { ...y, placement: n(e.target.value) } : y)))} />
            </label>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-xs text-fg-2">Played at<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-9 rounded-md border border-line bg-bg-2 px-2 text-sm" /></label>
        <label className="flex flex-1 flex-col gap-1 text-xs text-fg-2">Notes<Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
      </div>
      <label className="flex flex-col gap-1 text-xs text-fg-2">Reason for the change (required, kept in history)<Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></label>
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={pending || reason.trim().length < 3} onClick={() => confirm("Save this correction? All affected statistics, ratings and records will be rebuilt.") && save()}>Save correction</Button>
        {msg && <span role="status" className="text-sm text-fg-2">{msg}</span>}
      </div>
    </div>
  );
}
