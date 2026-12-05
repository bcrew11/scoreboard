import Link from "next/link";
import type { Outcome } from "@/lib/domain/types";
import { cn } from "./cn";

/** Grayscale avatar; initials when there is no photo. */
export function Avatar({ name, url, size = 24, className }: { name: string; url?: string | null; size?: number; className?: string }) {
  const initials = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" width={size} height={size} className={cn("shrink-0 rounded-full object-cover grayscale", className)} style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center rounded-full border border-line bg-bg-2 font-medium text-fg-2", className)} style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38) }}>
      {initials}
    </span>
  );
}

export function PlayerLink({ id, name, slug, avatarUrl, avatar = true, className }: { id: string; name: string; slug: string; avatarUrl?: string | null; avatar?: boolean; className?: string }) {
  return (
    <Link href={`/players/${slug}`} className={cn("inline-flex min-w-0 items-center gap-2 hover:text-accent", className)} data-player={id}>
      {avatar && <Avatar name={name} url={avatarUrl} size={20} />}
      <span className="truncate">{name}</span>
    </Link>
  );
}

const OUTCOME = { win: "W", loss: "L", draw: "D" } as const;

/** Recent form. Letters carry the meaning; color only reinforces it. */
export function FormDots({ outcomes, className }: { outcomes: Outcome[]; className?: string }) {
  if (!outcomes.length) return <span className="text-fg-3">—</span>;
  return (
    <span className={cn("inline-flex gap-[3px]", className)} aria-label={`Recent form: ${outcomes.map((o) => OUTCOME[o]).join(" ")}`}>
      {outcomes.map((o, i) => (
        <span key={i} aria-hidden className={cn("mono inline-flex h-[18px] w-[18px] items-center justify-center rounded-[3px] text-[10px] font-semibold",
          o === "win" ? "bg-fg text-bg" : o === "loss" ? "border border-line text-fg-3" : "border border-dashed border-fg-3 text-fg-2")}>
          {OUTCOME[o]}
        </span>
      ))}
    </span>
  );
}

export function Badge({ children, tone = "default", className }: { children: React.ReactNode; tone?: "default" | "accent" | "muted"; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 items-center rounded-[4px] border px-1.5 text-[11px] font-medium",
      tone === "accent" ? "border-accent/40 text-accent" : tone === "muted" ? "border-line text-fg-3" : "border-line text-fg-2", className)}>
      {children}
    </span>
  );
}

/** Rank change with an arrow glyph and sign, never color alone. */
export function RankDelta({ delta }: { delta: number | null | undefined }) {
  if (!delta) return <span className="text-fg-3" aria-label="No change">–</span>;
  return (
    <span className={cn("num text-xs", delta > 0 ? "text-accent" : "text-fg-3")} aria-label={delta > 0 ? `Up ${delta}` : `Down ${-delta}`}>
      {delta > 0 ? "▲" : "▼"}{Math.abs(delta)}
    </span>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="mono rounded border border-line px-1 text-[10px] text-fg-3">{children}</kbd>;
}
