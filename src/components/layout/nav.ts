import {
  Activity, BarChart3, CalendarRange, Gamepad2, GitCompareArrows, Flag, LayoutGrid, ListOrdered, Medal, MoreHorizontal, Settings, Shield, Trophy, Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon }

export const NAV: NavItem[] = [
  { href: "/", label: "Overview", icon: LayoutGrid },
  { href: "/standings", label: "Standings", icon: ListOrdered },
  { href: "/games", label: "Games", icon: Gamepad2 },
  { href: "/players", label: "Players", icon: Users },
  { href: "/head-to-head", label: "Head-to-head", icon: GitCompareArrows },
  { href: "/records", label: "Records", icon: Medal },
  { href: "/ratings", label: "Ratings", icon: BarChart3 },
  { href: "/tournaments", label: "Tournaments", icon: Trophy },
  { href: "/milestones", label: "Milestones", icon: Flag },
  { href: "/activity", label: "Activity", icon: Activity },
  { href: "/recap", label: "Season recap", icon: CalendarRange },
];

export const NAV_FOOTER: NavItem[] = [
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/admin", label: "Administration", icon: Shield },
];

export const MOBILE_NAV: NavItem[] = [
  { href: "/", label: "Overview", icon: LayoutGrid },
  { href: "/head-to-head", label: "Head-to-head", icon: GitCompareArrows },
  { href: "/games", label: "Games", icon: Gamepad2 },
  { href: "/players", label: "Players", icon: Users },
  { href: "/more", label: "More", icon: MoreHorizontal },
];

export const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
