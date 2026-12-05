"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "../ui/cn";
import { useAddResult } from "../entry/add-result-context";
import { isActive, MOBILE_NAV } from "./nav";

export function BottomNav({ isMember }: { isMember: boolean }) {
  const pathname = usePathname();
  const { open } = useAddResult();
  const hideFab = pathname.startsWith("/admin") || pathname.startsWith("/settings");
  return (
    <>
      {isMember && !hideFab && (
        <button type="button" onClick={() => open()} aria-label="Add result"
          className="fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-fg text-bg shadow-[var(--shadow)] active:scale-95 md:hidden"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 72px)" }}>
          <Plus size={24} />
        </button>
      )}
      <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur md:hidden">
        <div className="grid h-14 grid-cols-5">
          {MOBILE_NAV.map((n) => {
            const active = n.href === "/more"
              ? !MOBILE_NAV.slice(0, 4).some((m) => isActive(pathname, m.href))
              : isActive(pathname, n.href);
            const Icon = n.icon;
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                className={cn("flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium", active ? "text-fg" : "text-fg-3")}>
                <Icon size={20} strokeWidth={active ? 2 : 1.6} />
                {n.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
