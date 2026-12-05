import Link from "next/link";
import { ChevronRight, LogIn, Monitor } from "lucide-react";
import { MOBILE_NAV, NAV, NAV_FOOTER } from "@/components/layout/nav";
import { PageHeader } from "@/components/ui/panel";
import { requireViewer } from "@/lib/data/viewer";

export const metadata = { title: "More" };

export default async function MorePage() {
  const viewer = await requireViewer();
  const account = viewer.signedIn
    ? NAV_FOOTER.filter((n) => n.href !== "/admin" || viewer.isAdmin)
    : [{ href: "/login", label: "Sign in", icon: LogIn }];
  const items = [...NAV.filter((n) => !MOBILE_NAV.map((m) => m.href).includes(n.href)), ...account,
    { href: "/display", label: "Display mode", icon: Monitor }];
  return (
    <>
      <PageHeader title="More" />
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {items.map((n) => {
          const Icon = n.icon;
          return (
            <li key={n.href}>
              <Link href={n.href} className="flex h-12 items-center gap-3 px-4 text-[15px] active:bg-hover">
                <Icon size={18} strokeWidth={1.75} className="text-fg-2" /><span className="flex-1">{n.label}</span><ChevronRight size={16} className="text-fg-3" />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
