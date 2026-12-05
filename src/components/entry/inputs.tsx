"use client";
import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { formatTime, parseTime } from "@/lib/domain/format";
import { cn } from "../ui/cn";

/** Large numeric input with increment/decrement buttons and a numeric keyboard on mobile. */
export function NumberStepper({ value, onChange, min, max, step = 1, decimals = 0, label, id }: {
  value: number | null; onChange: (v: number | null) => void; min?: number | null; max?: number | null; step?: number; decimals?: number; label: string; id?: string;
}) {
  const [text, setText] = useState(value == null ? "" : String(value));
  const [synced, setSynced] = useState(value);
  // Adopt changes made from outside (steppers, reset) without an effect.
  if (value !== synced) {
    setSynced(value);
    const parsed = text.trim() === "" ? null : Number(text.replace(",", "."));
    if (parsed !== value) setText(value == null ? "" : String(value));
  }
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const bump = (d: number) => onChange(clamp(Number(((value ?? (d > 0 ? (min ?? 0) - step : (min ?? 0) + step)) + d).toFixed(decimals))));
  return (
    <div className="flex items-stretch overflow-hidden rounded-md border border-line bg-bg-2">
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => bump(-step)} className="flex w-11 items-center justify-center text-fg-2 hover:bg-hover hover:text-fg active:bg-hover"><Minus size={16} /></button>
      <input
        id={id}
        aria-label={label}
        inputMode={decimals > 0 ? "decimal" : "numeric"}
        pattern={decimals > 0 ? "[0-9]*[.,]?[0-9]*" : "[0-9]*"}
        value={text}
        placeholder="—"
        onChange={(e) => {
          const t = e.target.value.replace(",", ".");
          setText(t);
          if (t.trim() === "") return onChange(null);
          const n = Number(t);
          if (Number.isFinite(n)) onChange(n);
        }}
        onFocus={(e) => e.target.select()}
        className="num h-12 w-full min-w-0 border-x border-line bg-transparent text-center text-2xl font-semibold focus:outline-none"
      />
      <button type="button" aria-label={`Increase ${label}`} onClick={() => bump(step)} className="flex w-11 items-center justify-center text-fg-2 hover:bg-hover hover:text-fg active:bg-hover"><Plus size={16} /></button>
    </div>
  );
}

/** Time entry as m:ss.mmm. Stored as integer milliseconds. */
export function TimeInput({ value, onChange, label, id }: { value: number | null; onChange: (ms: number | null) => void; label: string; id?: string }) {
  const [text, setText] = useState(value == null ? "" : formatTime(value));
  const [invalid, setInvalid] = useState(false);
  return (
    <div>
      <input
        id={id}
        aria-label={label}
        aria-invalid={invalid}
        inputMode="decimal"
        placeholder="0:42.381"
        value={text}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          const ms = t.trim() ? parseTime(t) : null;
          setInvalid(t.trim() !== "" && ms == null);
          onChange(ms);
        }}
        onBlur={() => { if (value != null) setText(formatTime(value)); }}
        className={cn("num h-12 w-full rounded-md border bg-bg-2 px-3 text-center text-2xl font-semibold focus:outline-none", invalid ? "border-fg" : "border-line focus:border-fg-3")}
      />
      <p className="mt-1 text-xs text-fg-3">{invalid ? "Use minutes:seconds.milliseconds, e.g. 1:02.381" : "Minutes:seconds.milliseconds"}</p>
    </div>
  );
}

export function Chip({ selected, onClick, children, className, ...rest }: { selected?: boolean; onClick?: () => void; children: React.ReactNode; className?: string } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} {...rest}
      className={cn("inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm transition-colors active:scale-[0.98]",
        selected ? "border-fg bg-fg text-bg" : "border-line bg-bg-2 text-fg hover:bg-hover", className)}>
      {children}
    </button>
  );
}
