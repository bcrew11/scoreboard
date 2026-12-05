"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { requestCorrection, restoreResult, reviewResult, voidResult } from "@/lib/actions/results";
import { Button } from "../ui/button";
import { Textarea } from "../ui/fields";

export function ResultActions({ id, status, canUndo, canConfirm, canDispute, isAdmin, isMember }: {
  id: string; status: string; canUndo: boolean; canConfirm: boolean; canDispute: boolean; isAdmin: boolean; isMember: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<"none" | "correction" | "void">("none");
  const [text, setText] = useState("");
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => { const r = await fn(); setMsg(r.ok ? done : r.error ?? "Failed"); if (r.ok) { setMode("none"); setText(""); router.refresh(); } });
  if (!isMember) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {canUndo && status !== "voided" && <Button onClick={() => run(() => voidResult(id, "Undone by submitter"), "Result undone.")} disabled={pending}>Undo submission</Button>}
        {canConfirm && <Button variant="primary" onClick={() => run(() => reviewResult(id, "confirm"), "Confirmed.")} disabled={pending}>Confirm result</Button>}
        {isAdmin && (status === "pending" || status === "disputed") && <>
          <Button variant="primary" onClick={() => run(() => reviewResult(id, "approve"), "Approved.")} disabled={pending}>Approve</Button>
          <Button onClick={() => run(() => reviewResult(id, "reject"), "Rejected.")} disabled={pending}>Reject</Button>
        </>}
        {canDispute && status === "official" && <Button variant="ghost" onClick={() => run(() => reviewResult(id, "dispute"), "Marked as disputed.")} disabled={pending}>Dispute</Button>}
        {status !== "voided" && <Button variant="ghost" onClick={() => setMode(mode === "correction" ? "none" : "correction")}>Request correction</Button>}
        {isAdmin && status !== "voided" && <Button variant="danger" onClick={() => setMode(mode === "void" ? "none" : "void")}>Void</Button>}
        {isAdmin && status === "voided" && <Button onClick={() => run(() => restoreResult(id), "Restored.")} disabled={pending}>Restore</Button>}
      </div>
      {mode !== "none" && (
        <div className="flex flex-col gap-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={mode === "void" ? "Reason for voiding (kept in history)" : "What should change? e.g. the score was 7–4"} maxLength={1000} />
          <div><Button variant="primary" disabled={pending || text.trim().length < 3}
            onClick={() => (mode === "void" ? (confirm("Void this result? It will stop counting but stays in history and can be restored.") && run(() => voidResult(id, text), "Voided.")) : run(() => requestCorrection(id, text), "Correction requested. An administrator will review it."))}>
            {mode === "void" ? "Void result" : "Send request"}</Button></div>
        </div>
      )}
      {msg && <p role="status" className="text-sm text-fg-2">{msg}</p>}
    </div>
  );
}
