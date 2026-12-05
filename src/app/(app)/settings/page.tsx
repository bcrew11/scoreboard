import { AppearanceForm } from "@/components/settings/appearance-form";
import { ProfileForm } from "@/components/settings/profile-form";
import { PageHeader, Panel } from "@/components/ui/panel";
import { loadData } from "@/lib/data/load";
import { requireSignedIn } from "@/lib/data/viewer";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const viewer = await requireSignedIn();
  const { dataset: d } = await loadData();
  const me = d.players.find((p) => p.id === viewer.playerId);
  return (
    <>
      <PageHeader title="Settings" description={viewer.email ?? undefined} />
      <div className="flex flex-col gap-4">
        <Panel title="Appearance" note="Saved to your account"><AppearanceForm initial={viewer.appearance} /></Panel>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Profile"><ProfileForm playerId={viewer.isMember ? viewer.playerId : null} name={me?.displayName ?? ""} avatarUrl={me?.avatarUrl ?? null} /></Panel>
          <Panel title="Install on iPhone">
            <ol className="flex list-decimal flex-col gap-2 pl-4 text-[13px] text-fg-2">
              <li>Open Scoreboard in Safari and sign in.</li>
              <li>Tap the Share button, then <span className="text-fg">Add to Home Screen</span>.</li>
              <li>Open Scoreboard from the home screen icon. It runs full screen and stays signed in.</li>
            </ol>
            <p className="mt-3 text-xs text-fg-3">Installed web apps on iOS can be signed out if unused for several weeks, and do not support background sync. A connection is required to submit results.</p>
          </Panel>
        </div>
      </div>
    </>
  );
}
