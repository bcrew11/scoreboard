import { cn } from "../ui/cn";

/** Three ascending bars: a simple statistical mark. */
export function Mark({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden className={className}>
      <rect x="1" y="10" width="4" height="7" rx="1" fill="currentColor" opacity="0.45" />
      <rect x="7" y="6" width="4" height="11" rx="1" fill="currentColor" opacity="0.7" />
      <rect x="13" y="1" width="4" height="16" rx="1" fill="var(--accent)" />
    </svg>
  );
}

export function Wordmark({ collapsed, className }: { collapsed?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-fg", className)}>
      <Mark />
      {!collapsed && <span className="text-[15px] font-semibold tracking-[-0.02em]">scoreboard</span>}
    </span>
  );
}
