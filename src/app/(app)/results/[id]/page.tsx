import { requestNow } from "@/lib/time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ResultActions } from "@/components/stats/result-actions";
import { Badge } from "@/components/ui/bits";
import { PageHeader, Panel } from "@/components/ui/panel";
import { loadData } from "@/lib/data/load";
import { requireViewer } from "@/lib/data/viewer";
import { buildNames, buildSnapshot } from "@/lib/domain/engine";
import { formatDate, formatNumber, formatSigned, formatTime, ordinal } from "@/lib/domain/format";
import { FORMAT_LABELS } from "@/lib/domain/rules";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Result" };

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const { dataset: d, raw } = await loadData();
  const r = d.results.find((x) => x.id === id);
  const row = raw.results.find((x) => x.id === id);
  if (!r || !row) notFound();
  const names = buildNames(d);
  const tz = viewer.settings.timezone;
  const snap = buildSnapshot(d);
  const ratingEvents = snap.careerRatings.events.filter((e) => e.resultId === id);
  const supabase = await createClient();
  const proofUrl = r.proofPath ? (await supabase.storage.from("proofs").createSignedUrl(r.proofPath, 3600)).data?.signedUrl ?? null : null;
  const { data: revisions } = viewer.isMember
    ? await supabase.from("result_revisions").select("revision, action, reason, changed_at").eq("result_id", id).order("changed_at")
    : { data: [] as { revision: number; action: string; reason: string | null; changed_at: string }[] };
  const me = viewer.playerId;
  const participant = r.participants.some((p) => p.playerId === me);
  const parts = [...r.participants].sort((a, b) => (a.placement ?? 0) - (b.placement ?? 0));
  const children = d.results.filter((x) => x.parentResultId === id);
  const status = { official: "Official", pending: "Pending confirmation", disputed: "Disputed", rejected: "Rejected", voided: "Voided" }[r.status];
  return (
    <>
      <PageHeader title={`${names.game(r.gameId)} · ${names.category(r.categoryId)}`} description={<>{formatDate(r.playedAt, tz, true)} · {FORMAT_LABELS[r.rules.format]} · rules v{r.ruleVersion}</>}
        actions={<Badge tone={r.status === "official" ? "muted" : "accent"}>{status}</Badge>} />
      <div className="grid gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-7" title="Result">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left"><th className="label pb-2 font-medium">Place</th><th className="label pb-2 font-medium">Player</th>
              {r.rules.format === "team" && <th className="label pb-2 font-medium">Team</th>}
              {r.participants.some((p) => p.absolutePosition) && <th className="label pb-2 text-right font-medium">In-game</th>}
              {r.participants.some((p) => p.score != null) && <th className="label pb-2 text-right font-medium">{r.rules.labels.score ?? "Score"}</th>}
              {r.participants.some((p) => p.timeMs != null) && <th className="label pb-2 text-right font-medium">Time</th>}
              <th className="label pb-2 text-right font-medium">Rating</th></tr></thead>
            <tbody>
              {parts.map((p) => {
                const e = ratingEvents.find((x) => x.playerId === p.playerId);
                const team = r.teams.find((t) => t.teamIndex === p.teamIndex);
                return (
                  <tr key={p.playerId} className="border-b border-line/60">
                    <td className="num py-2.5 font-semibold">{ordinal(r.rules.format === "team" ? team?.placement ?? null : p.placement)}</td>
                    <td className="py-2.5"><Link href={`/players/${d.players.find((x) => x.id === p.playerId)?.slug}`} className="hover:text-accent">{names.player(p.playerId)}</Link></td>
                    {r.rules.format === "team" && <td className="py-2.5 text-fg-2">{String.fromCharCode(65 + (p.teamIndex ?? 0))}{team?.score != null && <span className="num ml-2">{formatNumber(team.score, r.rules.decimals)}</span>}</td>}
                    {r.participants.some((x) => x.absolutePosition) && <td className="num py-2.5 text-right text-fg-2">{ordinal(p.absolutePosition)}</td>}
                    {r.participants.some((x) => x.score != null) && <td className="num py-2.5 text-right">{formatNumber(p.score, r.rules.decimals)}</td>}
                    {r.participants.some((x) => x.timeMs != null) && <td className="num py-2.5 text-right">{formatTime(p.timeMs, r.rules.decimals || 3)}</td>}
                    <td className="num py-2.5 text-right text-fg-2">{e ? <>{Math.round(e.after)} <span className="text-xs">{formatSigned(e.delta, 1)}</span></> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {r.notes && <p className="mt-3 text-sm text-fg-2">{r.notes}</p>}
          {r.proofPath && (
            <figure className="mt-4">
              <figcaption className="label mb-2">Record photo</figcaption>
              {proofUrl
                ? <a href={proofUrl} target="_blank" rel="noreferrer">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={proofUrl} alt="Photo submitted as proof of this result" className="max-h-96 rounded-md border border-line object-contain" /></a>
                : <p className="text-sm text-fg-3">The photo could not be loaded.</p>}
            </figure>
          )}
          {children.length > 0 && <p className="mt-3 text-xs text-fg-3">Includes {children.length} linked result{children.length === 1 ? "" : "s"}; this result is not rated separately.</p>}
          {r.parentResultId && <p className="mt-3 text-xs text-fg-3">Part of <Link href={`/results/${r.parentResultId}`} className="underline">a larger result</Link>.</p>}
          {!r.countsForCareer && <p className="mt-3 text-xs text-fg-3">Tournament match; this tournament does not count toward career statistics.</p>}
        </Panel>
        <div className="flex flex-col gap-4 lg:col-span-5">
          <Panel title="Submission">
            <dl className="grid grid-cols-2 gap-y-2 text-[13px]">
              <dt className="text-fg-2">Played</dt><dd className="text-right">{formatDate(r.playedAt, tz, true)}</dd>
              <dt className="text-fg-2">Submitted</dt><dd className="text-right">{formatDate(r.submittedAt, tz, true)}</dd>
              <dt className="text-fg-2">Revision</dt><dd className="num text-right">{row.revision}</dd>
            </dl>
            {revisions && revisions.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1 border-t border-line pt-3 text-xs text-fg-2">
                {revisions.map((v, i) => <li key={i}>{formatDate(v.changed_at, tz, true)} · {v.action}{v.reason ? ` · ${v.reason}` : ""}</li>)}
              </ul>
            )}
          </Panel>
          <Panel title="Actions">
            <ResultActions id={id} status={r.status} isAdmin={viewer.isAdmin} isMember={viewer.isMember}
              canUndo={row.submitted_by === viewer.userId && requestNow() - Date.parse(r.submittedAt) < 10 * 60_000}
              canConfirm={r.status === "pending" && viewer.settings.verificationMode === "opponent" && participant && row.submitted_by !== viewer.userId}
              canDispute={participant || viewer.isAdmin} />
            {viewer.isAdmin && <Link href={`/admin/results?edit=${id}`} className="mt-3 inline-block text-[13px] text-fg-2 hover:text-fg">Edit in Administration</Link>}
          </Panel>
        </div>
      </div>
    </>
  );
}
