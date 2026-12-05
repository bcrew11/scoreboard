"use client";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "../ui/cn";

export interface Series { key: string; label: string; role?: "primary" | "secondary" | "muted" }

/**
 * Line chart for progressions (ratings, rivalry differential, personal bests).
 * Identity never depends on color alone: a legend is always shown for two or
 * more series, the highlighted series uses the accent, the rest stay grayscale,
 * and hovering a legend entry emphasizes that line.
 */
export function ProgressionChart({ data, series, height = 240, yLabel, baseline, valueFormat = "number", xFormat = "date" }: {
  data: Record<string, number | null | string>[];
  series: Series[];
  height?: number;
  yLabel?: string;
  baseline?: number;
  valueFormat?: "number" | "signed" | "time";
  xFormat?: "date" | "index";
}) {
  const [focus, setFocus] = useState<string | null>(null);
  if (!data.length) return null;
  const color = (s: Series) => (s.role === "primary" ? "var(--accent)" : s.role === "secondary" ? "var(--accent-2)" : "var(--fg-3)");
  const fmtX = (v: number | string) => (xFormat === "date" ? new Date(Number(v)).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : String(v));
  const fmtY = (v: number) => {
    if (valueFormat === "time") { const s = v / 1000; return s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, "0")}` : s.toFixed(3); }
    if (valueFormat === "signed") return (v > 0 ? "+" : "") + Math.round(v);
    return Math.round(v).toLocaleString();
  };
  return (
    <figure>
      <div style={{ height }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--line)" strokeOpacity={0.6} vertical={false} />
            <XAxis dataKey="x" tickFormatter={fmtX} stroke="var(--fg-3)" tick={{ fontSize: 11 }} tickLine={false} axisLine={{ stroke: "var(--line)" }} minTickGap={32} />
            <YAxis tickFormatter={fmtY} stroke="var(--fg-3)" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={valueFormat === "time" ? 56 : 40} domain={["auto", "auto"]}
              label={yLabel ? { value: yLabel, angle: -90, position: "insideLeft", fill: "var(--fg-3)", fontSize: 11 } : undefined} />
            {baseline != null && <ReferenceLine y={baseline} stroke="var(--line-strong)" strokeDasharray="3 3" />}
            <Tooltip
              cursor={{ stroke: "var(--line-strong)" }}
              contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 6, fontSize: 12, color: "var(--fg)" }}
              labelFormatter={(v) => fmtX(v as number)}
              formatter={(v, name) => [fmtY(Number(v)), series.find((s) => s.key === name)?.label ?? String(name)]}
            />
            {series.map((s) => (
              <Line key={s.key} dataKey={s.key} type="monotone" connectNulls dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }}
                stroke={color(s)} strokeWidth={focus === s.key || s.role === "primary" ? 2.25 : 1.5}
                strokeOpacity={focus && focus !== s.key ? 0.25 : s.role === "muted" ? 0.75 : 1}
                isAnimationActive animationDuration={700} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {series.length > 1 && (
        <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {series.map((s) => (
            <button key={s.key} type="button" onMouseEnter={() => setFocus(s.key)} onMouseLeave={() => setFocus(null)} onFocus={() => setFocus(s.key)} onBlur={() => setFocus(null)}
              className={cn("flex items-center gap-1.5 text-xs", s.role === "muted" ? "text-fg-2" : "text-fg")}>
              <span aria-hidden className="h-[2px] w-3 rounded" style={{ background: color(s), opacity: s.role === "muted" ? 0.75 : 1 }} />
              {s.label}
            </button>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
