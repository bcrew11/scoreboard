"use client";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { saveAppearance } from "@/lib/actions/settings";
import { normalizeHex } from "@/lib/theme/color";
import { ACCENTS, DEFAULT_APPEARANCE, TEAMS, themeVars, type AppearancePrefs } from "@/lib/theme/presets";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Segmented } from "../ui/tabs";

let systemListener: (() => void) | null = null;

/** Apply appearance to the whole page immediately (the server render catches up on the next navigation). */
function applyToDocument(p: AppearancePrefs) {
  const d = document.documentElement;
  const media = matchMedia("(prefers-color-scheme: light)");
  if (systemListener) { media.removeEventListener("change", systemListener); systemListener = null; }
  if (p.mode === "system") {
    systemListener = () => d.setAttribute("data-theme", media.matches ? "light" : "dark");
    media.addEventListener("change", systemListener);
  }
  const dark = themeVars(p, "dark"), light = themeVars(p, "light");
  d.classList.add("theme-transition");
  d.style.setProperty("--acc-d", dark["--accent"]!); d.style.setProperty("--acc2-d", dark["--accent-2"]!); d.style.setProperty("--accfg-d", dark["--accent-fg"]!);
  d.style.setProperty("--acc-l", light["--accent"]!); d.style.setProperty("--acc2-l", light["--accent-2"]!); d.style.setProperty("--accfg-l", light["--accent-fg"]!);
  d.setAttribute("data-mode", p.mode);
  d.setAttribute("data-motion", p.motion);
  d.setAttribute("data-theme", p.mode === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : p.mode);
  setTimeout(() => d.classList.remove("theme-transition"), 260);
}

export function AppearanceForm({ initial }: { initial: AppearancePrefs }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [hexText, setHexText] = useState(initial.customAccent ?? "");
  const [hex2Text, setHex2Text] = useState(initial.customSecondary ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheme = p.mode === "light" ? "light" : "dark";
  const vars = useMemo(() => themeVars(p, scheme), [p, scheme]);
  const team = TEAMS.find((t) => t.id === p.accent);

  // Every change applies to the whole app at once and is saved shortly after.
  const save = (next: AppearancePrefs) => {
    if (timer.current) clearTimeout(timer.current);
    setMsg("Saving…");
    timer.current = setTimeout(async () => {
      const r = await saveAppearance(next);
      setMsg(r.ok ? "Saved to your account." : r.error);
      if (r.ok) router.refresh();
    }, 500);
  };
  const set = (patch: Partial<AppearancePrefs>) => {
    const next = { ...p, ...patch };
    setP(next);
    if (next.accent === "custom" && !next.customAccent) return;
    applyToDocument(next);
    save(next);
  };

  const swatch = (id: string, name: string, colors: string[]) => (
    <button key={id} type="button" onClick={() => set({ accent: id })} aria-pressed={p.accent === id} title={name}
      className={cn("flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-[13px] transition-colors", p.accent === id ? "border-fg" : "border-line hover:border-line-strong")}>
      <span className="flex shrink-0 -space-x-1">{colors.map((c, i) => <span key={i} className="h-4 w-4 rounded-full border border-black/30" style={{ background: c }} />)}</span>
      <span className="truncate">{name}</span>
      {p.accent === id && <Check size={13} className="ml-auto shrink-0" />}
    </button>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap gap-6">
          <div><div className="label mb-2">Mode</div><Segmented label="Mode" value={p.mode} onChange={(mode) => set({ mode })} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }, { value: "system", label: "System" }]} /></div>
          <div><div className="label mb-2">Motion</div><Segmented label="Motion" value={p.motion} onChange={(motion) => set({ motion })} options={[{ value: "system", label: "System" }, { value: "reduce", label: "Reduced" }, { value: "full", label: "Full" }]} /></div>
        </div>
        <div>
          <div className="label mb-2">Accent</div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">{ACCENTS.map((a) => swatch(a.id, a.name, [a.primary]))}</div>
        </div>
        <div>
          <div className="label mb-2">Team colorways</div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-3">{TEAMS.map((t) => swatch(t.id, t.name, t.swatches))}</div>
          <p className="mt-2 text-xs text-fg-3">Team-inspired color palettes only. Not affiliated with or licensed by any team.</p>
        </div>
        <div>
          <div className="label mb-2">Custom</div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-fg-2">Primary
              <span className="flex items-center gap-2">
                <input type="color" aria-label="Pick primary color" value={normalizeHex(hexText) ?? "#8CB8F8"} onChange={(e) => { setHexText(e.target.value.toUpperCase()); set({ accent: "custom", customAccent: e.target.value.toUpperCase() }); }} className="h-9 w-10 cursor-pointer rounded border border-line bg-transparent" />
                <input aria-label="Primary HEX" value={hexText} placeholder="#8CB8F8" maxLength={7} onChange={(e) => { setHexText(e.target.value); const h = normalizeHex(e.target.value); if (h) set({ accent: "custom", customAccent: h }); }}
                  aria-invalid={hexText !== "" && !normalizeHex(hexText)} className="mono h-9 w-28 rounded-md border border-line bg-bg-2 px-2 text-sm uppercase" />
              </span>
            </label>
            <label className="flex flex-col gap-1 text-xs text-fg-2">Secondary (charts)
              <input aria-label="Secondary HEX" value={hex2Text} placeholder="Optional" maxLength={7} onChange={(e) => { setHex2Text(e.target.value); set({ customSecondary: normalizeHex(e.target.value) }); }}
                className="mono h-9 w-28 rounded-md border border-line bg-bg-2 px-2 text-sm uppercase" />
            </label>
          </div>
          {hexText !== "" && !normalizeHex(hexText) && <p className="mt-1 text-xs text-fg">Enter six hexadecimal digits, e.g. #8CB8F8.</p>}
        </div>
        {(team || (p.accent === "custom" && p.customSecondary)) && (
          <label className="flex items-center gap-2 text-sm text-fg-2"><input type="checkbox" checked={p.swapAccents} onChange={(e) => set({ swapAccents: e.target.checked })} />Swap primary and secondary accents</label>
        )}
        <p className="text-xs text-fg-3">Accents are automatically lightened or deepened to keep text contrast at WCAG AA in both dark and light modes.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" className="-ml-3" onClick={() => { setHexText(""); setHex2Text(""); setP(DEFAULT_APPEARANCE); applyToDocument(DEFAULT_APPEARANCE); save(DEFAULT_APPEARANCE); }}><RotateCcw size={14} />Reset to default</Button>
          {msg && <span role="status" className="text-sm text-fg-2">{msg}</span>}
        </div>
      </div>

      <div data-theme={scheme} style={{ ["--accent" as string]: vars["--accent"], ["--accent-2" as string]: vars["--accent-2"], ["--accent-fg" as string]: vars["--accent-fg"] }}
        className="h-fit rounded-lg border border-line bg-bg p-4 text-fg transition-colors" aria-label="Appearance preview">
        <div className="label mb-3">Preview</div>
        <div className="rounded-md border border-line bg-surface p-3">
          <div className="label">House record · Trackmania</div>
          <div className="num mt-1 text-[32px] font-semibold leading-9 text-accent">42.381</div>
          <div className="text-xs text-fg-2">Set 3 days ago</div>
        </div>
        <div className="mt-3 rounded-md border border-line bg-surface p-3 text-[13px]">
          {[["1", "Player A", "1642"], ["2", "Player B", "1588"], ["3", "Player C", "1503"]].map(([r, n, v], i) => (
            <div key={r} className="flex justify-between border-b border-line/60 py-1.5 last:border-0">
              <span><span className="num mr-3 font-semibold">{r}</span>{n}</span><span className={cn("num", i === 0 ? "font-semibold text-accent" : "text-fg-2")}>{v}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 rounded-md border border-line bg-surface p-3">
          <svg viewBox="0 0 200 60" className="h-16 w-full" aria-hidden>
            <polyline points="0,45 30,40 60,42 90,30 120,28 150,20 200,12" fill="none" stroke="var(--accent)" strokeWidth="2" />
            <polyline points="0,35 30,38 60,30 90,36 120,34 150,38 200,32" fill="none" stroke="var(--accent-2)" strokeWidth="1.5" />
          </svg>
          <div className="mt-1 flex gap-4 text-xs"><span className="flex items-center gap-1.5"><span className="h-[2px] w-3 bg-accent" />Player A</span><span className="flex items-center gap-1.5"><span className="h-[2px] w-3" style={{ background: "var(--accent-2)" }} />Player B</span></div>
        </div>
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-md border border-line bg-surface p-3 text-center">
          <span className="text-[13px]">Player A</span><span className="num text-xl font-semibold"><span className="text-accent">12</span><span className="mx-1 text-fg-3">–</span>9</span><span className="text-[13px] text-fg-2">Player B</span>
        </div>
      </div>
    </div>
  );
}
