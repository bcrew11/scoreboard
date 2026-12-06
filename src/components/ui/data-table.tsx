"use client";
import { LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "./cn";

export interface Column {
  label: string;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  /** Hide below this breakpoint. */
  hideBelow?: "sm" | "md" | "lg";
  width?: string;
  title?: string;
}

export interface Row {
  key: string;
  cells: React.ReactNode[];
  /** Sort values per column; null sorts last. */
  sort?: (string | number | null)[];
  href?: string;
  highlight?: boolean;
  muted?: boolean;
}

const hide = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell" };

/**
 * Compact, sortable statistics table with a sticky header. Rows animate into
 * new positions when the order changes (standings updates).
 */
export function DataTable({ columns, rows, initialSort, dense, caption, animateRows = false, stickyHeader = true }: {
  columns: Column[]; rows: Row[]; initialSort?: { col: number; dir: "asc" | "desc" }; dense?: boolean; caption?: string;
  animateRows?: boolean; stickyHeader?: boolean;
}) {
  const [sort, setSort] = useState<{ col: number; dir: "asc" | "desc" } | null>(initialSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const { col, dir } = sort;
    return [...rows].sort((a, b) => {
      const x = a.sort?.[col] ?? null, y = b.sort?.[col] ?? null;
      if (x === y) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return dir === "asc" ? c : -c;
    });
  }, [rows, sort]);

  const toggle = (i: number) =>
    setSort((s) => (s?.col === i ? { col: i, dir: s.dir === "desc" ? "asc" : "desc" } : { col: i, dir: "desc" }));

  // Row-reorder animation measures every row on each render: keep it to short tables.
  const animate = animateRows && rows.length <= 20;
  const Tr = animate ? motion.tr : "tr";
  return (
    <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <table className="w-full border-collapse text-[13px]">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className={cn(stickyHeader && "sticky top-0 z-10 bg-surface")}>
          <tr className="border-b border-line">
            {columns.map((c, i) => (
              <th
                key={i}
                scope="col"
                title={c.title}
                style={c.width ? { width: c.width } : undefined}
                aria-sort={sort?.col === i ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                className={cn("label whitespace-nowrap px-2 py-2 font-medium first:pl-0 last:pr-0", c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left", c.hideBelow && hide[c.hideBelow])}
              >
                {c.sortable ? (
                  <button type="button" onClick={() => toggle(i)} className={cn("inline-flex items-center gap-1 hover:text-fg", sort?.col === i && "text-fg")}>
                    {c.label}
                    {sort?.col === i && (sort.dir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                  </button>
                ) : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <LayoutGroup>
          <tbody>
            {sorted.map((r) => (
              <Tr
                key={r.key}
                {...(animate ? { layout: "position" as const, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } } : {})}
                className={cn("border-b border-line/70 last:border-0", r.href && "cursor-pointer hover:bg-hover", r.muted && "text-fg-3")}
              >
                {r.cells.map((cell, i) => {
                  const c = columns[i]!;
                  const content = r.href && i === 0 ? <Link href={r.href} className="block outline-offset-[-2px]">{cell}</Link> : cell;
                  return (
                    <td key={i} className={cn(dense ? "py-1.5" : "py-2.5", "px-2 first:pl-0 last:pr-0", c.align === "right" ? "text-right num" : c.align === "center" ? "text-center" : "text-left", c.hideBelow && hide[c.hideBelow], r.highlight && i === 0 && "relative")}>
                      {r.highlight && i === 0 && <span aria-hidden className="absolute -left-3 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded bg-accent md:-left-4" />}
                      {content}
                    </td>
                  );
                })}
              </Tr>
            ))}
          </tbody>
        </LayoutGroup>
      </table>
    </div>
  );
}
