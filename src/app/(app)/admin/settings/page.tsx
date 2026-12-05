import { Flash } from "@/components/admin/flash";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/fields";
import { PageHeader, Panel } from "@/components/ui/panel";
import { saveSettings } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/data/viewer";
import type { SearchParams } from "@/lib/view";

export const metadata = { title: "Settings · Administration" };

export default async function AdminSettings({ searchParams }: { searchParams: SearchParams }) {
  const v = await requireAdmin();
  const sp = await searchParams;
  const s = v.settings;
  return (
    <>
      <PageHeader title="Application settings" />
      <Flash sp={sp} />
      <form action={saveSettings} className="grid gap-4 xl:grid-cols-2">
        <Panel title="Access and verification">
          <div className="flex flex-col gap-4">
            <Checkbox name="guest" defaultChecked={s.guestAccess} label="Anyone with the link can view (read-only). Signing in is needed only to make changes." />
            <label className="flex flex-col gap-1.5 text-[13px] text-fg-2">Result verification
              <Select name="verification" defaultValue={s.verificationMode}>
                <option value="none">Official immediately</option>
                <option value="opponent">Opponent confirmation required</option>
                <option value="admin">Administrator approval required</option>
              </Select>
              <span className="text-xs text-fg-3">Pending results do not affect standings until confirmed. Administrator entries are always official.</span>
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] text-fg-2">Time zone for display<Input name="timezone" defaultValue={s.timezone} /></label>
          </div>
        </Panel>
        <Panel title="Milestones and display">
          <div className="flex flex-col gap-4 text-[13px] text-fg-2">
            <label className="flex flex-col gap-1.5">Career victory milestones<Input name="victories" defaultValue={s.milestones.victoryThresholds.join(", ")} /></label>
            <label className="flex flex-col gap-1.5">Consecutive victory milestones<Input name="streaks" defaultValue={s.milestones.streakThresholds.join(", ")} /></label>
            <label className="flex flex-col gap-1.5">Rating milestones<Input name="ratings" defaultValue={s.milestones.ratingThresholds.join(", ")} /></label>
            <Checkbox name="rotate" defaultChecked={s.display.rotate} label="Display mode rotates between views" />
            <label className="flex items-center gap-2">Rotation interval (seconds)<Input name="interval" defaultValue={s.display.intervalSeconds} className="w-20" /></label>
          </div>
        </Panel>
        <div className="xl:col-span-2"><Button type="submit" variant="primary">Save settings</Button></div>
      </form>
    </>
  );
}
