"use client";
import { motion } from "motion/react";
import { LogIn, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { cn } from "../ui/cn";
import { Kbd } from "../ui/bits";
import { useAddResult } from "../entry/add-result-context";
import { isActive, NAV, NAV_FOOTER, type NavItem } from "./nav";
import { Wordmark } from "./wordmark";

// Collapsed state is a per-device preference kept in local storage.
const listeners = new Set<() => void>();
const subscribeSidebar = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const readSidebar = () => { try { return localStorage.getItem("sb-sidebar") === "1"; } catch { return false; } };

export function Sidebar({ isAdmin, isMember, signedIn }: { isAdmin: boolean; isMember: boolean; signedIn: boolean }) {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribeSidebar, readSidebar, () => false);
  const { open } = useAddResult();
  const toggle = () => { try { localStorage.setItem("sb-sidebar", collapsed ? "0" : "1"); } catch {} listeners.forEach((l) => l()); };

  const item = (n: NavItem) => {
    const active = isActive(pathname, n.href);
    const Icon = n.icon;
    return (
      <Link key={n.href} href={n.href} title={collapsed ? n.label : undefined} aria-current={active ? "page" : undefined}
        className={cn("relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors", active ? "bg-hover text-fg" : "text-fg-2 hover:bg-hover/60 hover:text-fg")}>
        {active && <motion.span layoutId="nav-active" className="absolute left-0 top-1.5 h-5 w-[2px] rounded bg-accent" transition={{ duration: 0.2 }} />}
        <Icon size={16} strokeWidth={1.75} className="shrink-0" />
        {!collapsed && <span className="truncate">{n.label}</span>}
      </Link>
    );
  };

  return (
    <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-bg-2 transition-[width] duration-200 md:flex", collapsed ? "w-[60px]" : "w-[224px]")}>
      <div className={cn("flex h-14 items-center", collapsed ? "justify-center" : "justify-between px-4")}>
        <Link href="/" aria-label="Scoreboard overview"><Wordmark collapsed={collapsed} /></Link>
        {!collapsed && (
          <button type="button" onClick={toggle} aria-label="Collapse sidebar" className="rounded p-1 text-fg-3 hover:text-fg"><PanelLeftClose size={16} /></button>
        )}
      </div>
      {isMember && (
        <div className={cn("pb-3", collapsed ? "px-2" : "px-3")}>
          <button type="button" onClick={() => open()} className={cn("flex h-9 w-full items-center justify-center gap-2 rounded-md bg-fg text-[13px] font-medium text-bg hover:opacity-90", collapsed && "px-0")}>
            <Plus size={16} />
            {!collapsed && <>Add result <Kbd>N</Kbd></>}
          </button>
        </div>
      )}
      <nav aria-label="Main" className={cn("flex flex-1 flex-col gap-0.5 overflow-y-auto", collapsed ? "px-2" : "px-3")}>{NAV.map(item)}</nav>
      <nav aria-label="Account" className={cn("flex flex-col gap-0.5 border-t border-line py-3", collapsed ? "px-2" : "px-3")}>
        {signedIn
          ? NAV_FOOTER.filter((n) => n.href !== "/admin" || isAdmin).map(item)
          : item({ href: "/login", label: "Sign in", icon: LogIn })}
        {collapsed && (
          <button type="button" onClick={toggle} aria-label="Expand sidebar" className="flex h-8 items-center justify-center rounded-md text-fg-3 hover:text-fg"><PanelLeftOpen size={16} /></button>
        )}
      </nav>
    </aside>
  );
}
