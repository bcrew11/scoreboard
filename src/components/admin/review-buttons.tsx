"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { restoreResult, reviewCorrection, reviewResult, voidResult } from "@/lib/actions/results";
import { Button } from "../ui/button";

export function ReviewButtons({ kind, id }: { kind: "result" | "correction" | "voided" | "official"; id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { const r = await fn(); if (!r.ok) alert(r.error); router.refresh(); });
  if (kind === "result") return <span className="flex gap-1"><Button size="sm" variant="primary" disabled={pending} onClick={() => run(() => reviewResult(id, "approve"))}>Approve</Button><Button size="sm" disabled={pending} onClick={() => run(() => reviewResult(id, "reject"))}>Reject</Button></span>;
  if (kind === "correction") return <span className="flex gap-1"><Button size="sm" variant="primary" disabled={pending} onClick={() => run(() => reviewCorrection(id, true, "Accepted"))}>Mark resolved</Button><Button size="sm" disabled={pending} onClick={() => run(() => reviewCorrection(id, false, "Declined"))}>Decline</Button></span>;
  if (kind === "voided") return <Button size="sm" disabled={pending} onClick={() => run(() => restoreResult(id))}>Restore</Button>;
  return <Button size="sm" variant="ghost" disabled={pending} onClick={() => { const reason = prompt("Reason for voiding (kept in history):"); if (reason) run(() => voidResult(id, reason)); }}>Void</Button>;
}
