import { LinkTabs } from "@/components/ui/tabs";
import { requireAdmin } from "@/lib/data/viewer";

const TABS = [
  ["Overview", "/admin"], ["Players", "/admin/players"], ["Games", "/admin/games"], ["Results", "/admin/results"], ["Seasons", "/admin/seasons"],
  ["Rankings", "/admin/rankings"], ["Data", "/admin/data"], ["Audit log", "/admin/audit"], ["Settings", "/admin/settings"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <div className="mb-1 text-xs text-fg-3">Administration</div>
      <div className="mb-6"><LinkTabs tabs={TABS.map(([label, href]) => ({ label, value: href, href }))} /></div>
      {children}
    </>
  );
}
