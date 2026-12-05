"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createTournament, setTournamentStatus } from "@/lib/actions/tournaments";
import { Button } from "../ui/button";
import { Checkbox, Field, Input, Select } from "../ui/fields";
import { Sheet } from "../ui/sheet";

export function TournamentControls({ id, status, champion }: { id: string; status: string; champion: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (s: "active" | "complete" | "cancelled") => {
    if (s === "cancelled" && !confirm("Cancel this tournament? Its results remain in the record.")) return;
    start(async () => { const r = await setTournamentStatus(id, s, champion); if (!r.ok) setError(r.error); else router.refresh(); });
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "draft" && <Button onClick={() => run("active")} disabled={pending}>Start tournament</Button>}
      {status === "active" && champion && <Button variant="primary" onClick={() => run("complete")} disabled={pending}>Finalize results</Button>}
      {status === "complete" && <Button onClick={() => run("active")} disabled={pending}>Reopen for corrections</Button>}
      {status !== "cancelled" && status !== "complete" && <Button variant="ghost" onClick={() => run("cancelled")} disabled={pending}>Cancel</Button>}
      {error && <span className="text-sm">{error}</span>}
    </div>
  );
}

export function CreateTournament({ categories, players }: { categories: { id: string; label: string; versus: boolean }[]; players: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const submit = (fd: FormData, startNow: boolean) => {
    setError(null);
    start(async () => {
      const res = await createTournament({
        name: String(fd.get("name") ?? ""), categoryId: String(fd.get("category")), format: fd.get("format") as "single_elimination",
        bestOf: Number(fd.get("bestOf")), seeding: fd.get("seeding") as "manual", playerIds: picked, countsForCareer: fd.get("counts") === "on",
        grandFinalReset: fd.get("reset") === "on", matchRules: String(fd.get("rules") ?? "") || undefined, start: startNow,
      });
      if (!res.ok) { setError(res.error); return; }
      setOpen(false);
      router.push(`/tournaments/${res.data.id}`);
    });
  };
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>New tournament</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="New tournament" wide>
        <form className="flex flex-col gap-4 pb-2" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget), true); }}>
          <Field label="Name" htmlFor="t-name"><Input id="t-name" name="name" required maxLength={80} placeholder="December Cup" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Game and category" htmlFor="t-cat"><Select id="t-cat" name="category">{categories.filter((c) => c.versus).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
            <Field label="Format" htmlFor="t-format"><Select id="t-format" name="format"><option value="single_elimination">Single elimination</option><option value="double_elimination">Double elimination</option><option value="round_robin">Round robin</option></Select></Field>
            <Field label="Series length" htmlFor="t-bo"><Select id="t-bo" name="bestOf"><option value="1">Single game</option><option value="3">Best of 3</option><option value="5">Best of 5</option><option value="7">Best of 7</option></Select></Field>
            <Field label="Seeding" htmlFor="t-seed" hint="Manual uses the order players are selected below."><Select id="t-seed" name="seeding"><option value="manual">Manual</option><option value="rating">By rating</option><option value="random">Random</option></Select></Field>
          </div>
          <Field label={`Participants (${picked.length})`}>
            <div className="flex flex-wrap gap-2">
              {players.map((p) => {
                const i = picked.indexOf(p.id);
                return (
                  <button key={p.id} type="button" aria-pressed={i >= 0} onClick={() => setPicked((x) => (i >= 0 ? x.filter((y) => y !== p.id) : [...x, p.id]))}
                    className={`h-9 rounded-md border px-3 text-sm ${i >= 0 ? "border-fg bg-fg text-bg" : "border-line bg-bg-2"}`}>
                    {i >= 0 && <span className="num mr-1.5 text-xs opacity-70">{i + 1}</span>}{p.name}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Match rules" htmlFor="t-rules"><Input id="t-rules" name="rules" maxLength={500} placeholder="Optional" /></Field>
          <div className="flex flex-col gap-2">
            <Checkbox name="counts" defaultChecked label="Tournament matches count toward career records and ratings" />
            <Checkbox name="reset" defaultChecked label="Double elimination: grand-final reset" />
          </div>
          {error && <p role="alert" className="text-sm">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button disabled={pending || picked.length < 2} onClick={(e) => submit(new FormData((e.currentTarget as HTMLButtonElement).form!), false)}>Save as draft</Button>
            <Button type="submit" variant="primary" disabled={pending || picked.length < 2}>Create and start</Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
