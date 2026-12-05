import { cn } from "../ui/cn";

/**
 * Horizontal bars in plain HTML: label, bar, value. Values are always printed,
 * so no information depends on bar length or color alone.
 */
export function BarList({ rows, max, className }: {
  rows: { key: string; label: React.ReactNode; value: number | null; display: string; highlight?: boolean; sub?: string }[];
  max?: number; className?: string;
}) {
  const top = max ?? Math.max(0, ...rows.map((r) => r.value ?? 0));
  return (
    <ul className={cn("flex flex-col gap-2", className)}>
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-[13px]">
          <span className="truncate text-fg-2">{r.label}</span>
          <span className="relative h-2 overflow-hidden rounded-[2px] bg-bg-2" aria-hidden>
            <span className={cn("absolute inset-y-0 left-0 rounded-r-[2px] transition-[width] duration-700", r.highlight ? "bg-accent" : "bg-fg-3")}
              style={{ width: `${top > 0 && r.value != null ? Math.max(2, (r.value / top) * 100) : 0}%` }} />
          </span>
          <span className="num min-w-12 text-right">{r.display}{r.sub && <span className="ml-1 text-fg-3">{r.sub}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

/** Vertical column chart for distributions (placements, activity per week). */
export function Columns({ rows, height = 96 }: { rows: { key: string; label: string; value: number; highlight?: boolean }[]; height?: number }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div>
      <div className="flex items-end gap-[2px]" style={{ height }} role="img" aria-label={rows.map((r) => `${r.label}: ${r.value}`).join(", ")}>
        {rows.map((r) => (
          <div key={r.key} className="group relative flex h-full flex-1 items-end" title={`${r.label}: ${r.value}`}>
            <div className={cn("w-full rounded-t-[3px] transition-[height] duration-700", r.highlight ? "bg-accent" : "bg-fg-3/70 group-hover:bg-fg-2")}
              style={{ height: `${(r.value / top) * 100}%`, minHeight: r.value > 0 ? 2 : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px]">
        {rows.map((r, i) => (
          <span key={r.key} className="num flex-1 truncate text-center text-[10px] text-fg-3">{rows.length <= 12 || i % Math.ceil(rows.length / 8) === 0 ? r.label : ""}</span>
        ))}
      </div>
    </div>
  );
}
