import { AuthShell } from "@/components/auth/auth-shell";

export const metadata = { title: "Offline" };
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <AuthShell title="No connection">
      <p className="text-sm text-fg-2">Scoreboard needs a connection to load this page and to submit results. Nothing you entered has been saved twice. Reconnect and try again.</p>
    </AuthShell>
  );
}
