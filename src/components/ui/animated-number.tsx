"use client";
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { DASH, formatNumber, formatPct, formatSigned, formatTime } from "@/lib/domain/format";
import { cn } from "./cn";

export type NumberKind = "number" | "pct" | "time" | "signed" | "rating";

function fmt(v: number, kind: NumberKind, decimals: number) {
  switch (kind) {
    case "pct": return formatPct(v, decimals);
    case "time": return formatTime(v, decimals || 3);
    case "signed": return formatSigned(v, decimals);
    case "rating": return formatNumber(v, 0);
    default: return formatNumber(v, decimals);
  }
}

/**
 * Interpolates from the previous value to the new one (400–600 ms) with
 * tabular digits so nothing shifts. Precision is preserved throughout.
 * The first render shows the final value immediately: information is never delayed.
 */
export function AnimatedNumber({ value, kind = "number", decimals = 0, className, suffix }: {
  value: number | null | undefined; kind?: NumberKind; decimals?: number; className?: string; suffix?: string;
}) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(value ?? null);
  const [flash, setFlash] = useState(false);
  const prev = useRef(value ?? null);

  useEffect(() => {
    const from = prev.current;
    prev.current = value ?? null;
    if (value == null || from == null || from === value || reduce) { setDisplay(value ?? null); return; }
    setFlash(true);
    const controls = animate(from, value, {
      duration: 0.5,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setDisplay(kind === "time" ? Math.round(v) : v),
      onComplete: () => setTimeout(() => setFlash(false), 700),
    });
    return () => controls.stop();
  }, [value, reduce, kind]);

  return (
    <span className={cn("num", flash && "flash", className)}>
      {display == null ? DASH : fmt(display, kind, decimals)}
      {display != null && suffix}
    </span>
  );
}
