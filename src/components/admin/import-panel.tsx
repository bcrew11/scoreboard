"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { previewImport, runImport } from "@/lib/actions/import";
import { Button } from "../ui/button";
import { Textarea } from "../ui/fields";

const SAMPLE = `result,played_at,game,category,player,placement,position,score,time,team,notes
1,2026-09-01T20:00:00-05:00,sack-the-boot,match,alex,,,7,,,
1,2026-09-01T20:00:00-05:00,sack-the-boot,match,blake,,,3,,,
2,2026-09-02T21:15:00-05:00,mario-kart-8-deluxe,race,alex,1,3,,,,
2,2026-09-02T21:15:00-05:00,mario-kart-8-deluxe,race,blake,2,6,,,,`;

export function ImportPanel() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewImport>> | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const valid = preview?.results.filter((r) => !r.errors.length).length ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <input type="file" accept=".csv,text/csv" aria-label="CSV file" className="text-[13px] text-fg-2" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setText(await f.text()); setPreview(null); } }} />
      <Textarea value={text} onChange={(e) => { setText(e.target.value); setPreview(null); }} placeholder={SAMPLE} className="mono min-h-36 text-xs" />
      <div className="flex flex-wrap gap-2">
        <Button disabled={!text || pending} onClick={() => start(async () => { setOutcome(null); setPreview(await previewImport(text)); })}>Preview</Button>
        <Button variant="primary" disabled={!valid || pending} onClick={() => confirm(`Import ${valid} result${valid === 1 ? "" : "s"}? Rows with errors are skipped.`) && start(async () => {
          const r = await runImport(text);
          setOutcome(`Created ${r.created}. Already imported ${r.duplicates}. Skipped ${r.skipped}.${r.failures.length ? ` Failed: ${r.failures.join("; ")}` : ""}`);
          router.refresh();
        })}>Import {valid || ""} valid</Button>
        <Button variant="ghost" onClick={() => setText(SAMPLE)}>Insert example</Button>
      </div>
      {preview && (
        <div className="max-h-72 overflow-auto rounded-md border border-line">
          {preview.errors.map((e) => <p key={e} className="px-3 py-2 text-sm">{e}</p>)}
          <table className="w-full text-xs">
            <tbody>
              {preview.results.map((r) => (
                <tr key={r.key} className="border-b border-line/60">
                  <td className="mono px-2 py-1.5 text-fg-3">{r.key}</td><td className="px-2 py-1.5">{r.label}</td><td className="num px-2 py-1.5 text-fg-2">{r.playedAt.slice(0, 16)}</td>
                  <td className="px-2 py-1.5">{r.errors.length ? <span className="text-fg">{r.errors.join(" ")}</span> : <span className="text-fg-3">Valid</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {outcome && <p role="status" className="text-sm text-fg-2">{outcome}</p>}
    </div>
  );
}
