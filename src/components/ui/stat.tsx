import { AnimatedNumber, type NumberKind } from "./animated-number";
import { cn } from "./cn";

/** A single statistical metric with a large tabular numeral. */
export function Stat({ label, value, kind, decimals, sub, accent, className, text, size = "md" }: {
  label: string; value?: number | null; kind?: NumberKind; decimals?: number; sub?: React.ReactNode; accent?: boolean;
  className?: string; text?: React.ReactNode; size?: "sm" | "md" | "lg";
}) {
  const sizes = { sm: "text-xl", md: "text-[28px] leading-8", lg: "text-[44px] leading-[48px]" };
  return (
    <div className={cn("min-w-0", className)}>
      <div className="label">{label}</div>
      <div className={cn("mt-1 truncate font-semibold tracking-tight", sizes[size], accent && "text-accent")}>
        {text ?? <AnimatedNumber value={value} kind={kind} decimals={decimals} />}
      </div>
      {sub && <div className="mt-0.5 truncate text-xs text-fg-2">{sub}</div>}
    </div>
  );
}

export function StatRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4", className)}>{children}</div>;
}
