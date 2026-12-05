/** Display formatting. Unavailable values are shown as an em dash, never as zero. */
export const DASH = "—";

/** Format integer milliseconds as m:ss.mmm (or s.mmm under a minute). */
export function formatTime(ms: number | null | undefined, decimals = 3): string {
  if (ms == null || !Number.isFinite(ms)) return DASH;
  const neg = ms < 0;
  let abs = Math.abs(Math.round(ms));
  const h = Math.floor(abs / 3_600_000);
  abs -= h * 3_600_000;
  const m = Math.floor(abs / 60_000);
  abs -= m * 60_000;
  const s = Math.floor(abs / 1000);
  const frac = abs - s * 1000;
  const fracStr = decimals > 0 ? "." + String(frac).padStart(3, "0").slice(0, decimals) : "";
  const body = h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${fracStr}`
    : m > 0
      ? `${m}:${String(s).padStart(2, "0")}${fracStr}`
      : `${s}${fracStr}`;
  return (neg ? "-" : "") + body;
}

/**
 * Parse "1:02.381", "62.381", "0:42.5" or "1:02:03.004" into integer milliseconds.
 * Returns null for invalid input. Never uses floating-point seconds for storage.
 */
export function parseTime(input: string): number | null {
  const s = input.trim();
  const m = /^(?:(\d+):)?(?:(\d+):)?(\d+)(?:\.(\d{1,3}))?$/.exec(s);
  if (!m) return null;
  const parts = [m[1], m[2]].filter((x) => x !== undefined).map(Number);
  const secs = Number(m[3]);
  const ms = m[4] ? Number(m[4].padEnd(3, "0")) : 0;
  let hours = 0, mins = 0;
  if (parts.length === 2) { hours = parts[0]!; mins = parts[1]!; }
  else if (parts.length === 1) mins = parts[0]!;
  if (parts.length >= 1 && secs >= 60) return null;
  if (parts.length === 2 && mins >= 60) return null;
  return ((hours * 60 + mins) * 60 + secs) * 1000 + ms;
}

export function formatNumber(n: number | null | undefined, decimals = 0): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function formatSigned(n: number | null | undefined, decimals = 0): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  const r = Number(n.toFixed(decimals));
  return (r > 0 ? "+" : r < 0 ? "−" : "±") + formatNumber(Math.abs(r), decimals);
}

/** 0.6667 -> "66.7%". */
export function formatPct(ratio: number | null | undefined, decimals = 1): string {
  if (ratio == null || !Number.isFinite(ratio)) return DASH;
  return `${(ratio * 100).toFixed(decimals)}%`;
}

export function ordinal(n: number | null | undefined): string {
  if (n == null) return DASH;
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
}

export function ordinalWord(n: number): string {
  const words = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
  return words[n] ?? ordinal(n);
}

export function formatRecord(w: number, l: number, d = 0, showDraws = d > 0): string {
  return showDraws ? `${w}–${l}–${d}` : `${w}–${l}`;
}

export function formatValue(value: number | null | undefined, kind: "time" | "score" | "count" | "rating" | "margin", decimals = 0, unit = ""): string {
  if (value == null) return DASH;
  switch (kind) {
    case "time": return formatTime(value, decimals || 3);
    case "rating": return formatNumber(value, 0);
    case "margin": return formatNumber(value, decimals);
    default: return formatNumber(value, decimals) + (unit ? ` ${unit}` : "");
  }
}

/** Format a UTC timestamp in a given IANA timezone. */
export function formatDate(at: number | string | Date, timeZone?: string, withTime = false): string {
  const d = new Date(at);
  return d.toLocaleString("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

export function formatDuration(ms: number): string {
  const days = Math.floor(ms / 86_400_000);
  if (days >= 365) return `${(days / 365).toFixed(1)} yr`;
  if (days >= 1) return `${days} day${days === 1 ? "" : "s"}`;
  const hours = Math.floor(ms / 3_600_000);
  return hours >= 1 ? `${hours} hr` : "< 1 hr";
}
