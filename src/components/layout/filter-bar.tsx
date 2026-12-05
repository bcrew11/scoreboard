"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { cn } from "../ui/cn";

interface Opt { value: string; label: string }

/**
 * Filters live in the URL so views are shareable and the server computes the
 * filtered statistics. Every applicable statistic on the page responds.
 */
export function FilterBar({ games, categories, players, seasons, show = ["range", "game", "category", "player"] }: {
  games: Opt[]; categories: (Opt & { game: string })[]; players: Opt[]; seasons: Opt[];
  show?: ("range" | "game" | "category" | "player")[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    start(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const range = sp.get("range") ?? "all";
  const game = sp.get("game") ?? "";
  const sel = "h-8 rounded-md border border-line bg-surface px-2.5 pr-7 text-[13px] text-fg focus:outline-none focus:border-fg-3 appearance-none bg-[length:10px] bg-no-repeat bg-[right_8px_center]";
  const chevron = { backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%23888' fill='none'/%3E%3C/svg%3E\")" };
  return (
    <div className={cn("flex flex-wrap items-center gap-2 transition-opacity", pending && "opacity-60")} aria-busy={pending}>
      {show.includes("range") && (
        <>
          <select aria-label="Time period" className={sel} style={chevron} value={range === "season" && sp.get("season") ? `season:${sp.get("season")}` : range}
            onChange={(e) => {
              const v = e.target.value;
              if (v.startsWith("season:")) set({ range: "season", season: v.slice(7), from: null, to: null });
              else set({ range: v === "all" ? null : v, season: null, ...(v !== "custom" ? { from: null, to: null } : {}) });
            }}>
            <option value="all">All time</option>
            <option value="season">Current season</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="custom">Custom range</option>
            {seasons.length > 0 && <optgroup label="Seasons">{seasons.map((s) => <option key={s.value} value={`season:${s.value}`}>{s.label}</option>)}</optgroup>}
          </select>
          {range === "custom" && (
            <>
              <input type="date" aria-label="From" className={sel} defaultValue={sp.get("from") ?? ""} onChange={(e) => set({ from: e.target.value || null })} />
              <input type="date" aria-label="To" className={sel} defaultValue={sp.get("to") ?? ""} onChange={(e) => set({ to: e.target.value || null })} />
            </>
          )}
        </>
      )}
      {show.includes("game") && (
        <select aria-label="Game" className={sel} style={chevron} value={game} onChange={(e) => set({ game: e.target.value || null, category: null })}>
          <option value="">All games</option>
          {games.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
        </select>
      )}
      {show.includes("category") && game && (
        <select aria-label="Category" className={sel} style={chevron} value={sp.get("category") ?? ""} onChange={(e) => set({ category: e.target.value || null })}>
          <option value="">All categories</option>
          {categories.filter((c) => c.game === game).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      )}
      {show.includes("player") && (
        <select aria-label="Player" className={sel} style={chevron} value={sp.get("player") ?? ""} onChange={(e) => set({ player: e.target.value || null })}>
          <option value="">All players</option>
          {players.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      )}
    </div>
  );
}
