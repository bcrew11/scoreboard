"use client";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useId } from "react";
import { cn } from "./cn";

/** Link tabs with an animated underline. Active when `param` equals the tab value (or path matches). */
export function LinkTabs({ tabs, param, className }: { tabs: { label: string; value: string; href: string }[]; param?: string; className?: string }) {
  const id = useId();
  const pathname = usePathname();
  const search = useSearchParams();
  const current = param ? search.get(param) ?? tabs[0]?.value : pathname;
  return (
    <nav className={cn("scrollbar-none -mx-4 flex gap-5 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0", className)}>
      {tabs.map((t) => {
        const active = param ? current === t.value : current === t.href;
        return (
          <Link key={t.value} href={t.href} scroll={false} aria-current={active ? "page" : undefined}
            className={cn("relative whitespace-nowrap pb-2.5 pt-1 text-[13px] transition-colors", active ? "text-fg" : "text-fg-2 hover:text-fg")}>
            {t.label}
            {active && <motion.span layoutId={`tab-${id}`} className="absolute inset-x-0 -bottom-px h-[2px] bg-fg" transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }} />}
          </Link>
        );
      })}
    </nav>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = "md", label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; size?: "sm" | "md"; label?: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-line bg-bg-2 p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn("relative rounded-[5px] px-3 font-medium transition-colors", size === "sm" ? "h-7 text-xs" : "h-8 text-[13px]", value === o.value ? "text-fg" : "text-fg-2 hover:text-fg")}>
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-[5px] border border-line bg-surface" transition={{ duration: 0.2 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
