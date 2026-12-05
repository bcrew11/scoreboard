import type { CategoryRules } from "@/lib/domain/rules";
import { FORMAT_LABELS, SCORING_FORMATS } from "@/lib/domain/rules";

/** Form fields for a category's scoring rules. Server-rendered; validated by the shared Zod schema on save. */
export function RulesFields({ rules, defaults }: { rules?: CategoryRules; defaults?: { requireRecordProof?: boolean } }) {
  const r = rules;
  const num = "h-8 w-20 rounded-md border border-line bg-bg-2 px-2 text-[13px] num";
  const box = (name: string, label: string, def: boolean) => (
    <label className="flex items-center gap-2 text-[13px] text-fg-2"><input type="checkbox" name={name} defaultChecked={def} />{label}</label>
  );
  const n = (name: string, label: string, def: number | null | undefined, hint?: string) => (
    <label className="flex flex-col gap-1 text-xs text-fg-2" title={hint}>{label}<input name={name} inputMode="decimal" defaultValue={def ?? ""} className={num} /></label>
  );
  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-xs text-fg-2">Scoring format
        <select name="format" defaultValue={r?.format ?? "head_to_head"} className="h-9 rounded-md border border-line bg-bg-2 px-2 text-sm">
          {SCORING_FORMATS.map((f) => <option key={f} value={f}>{FORMAT_LABELS[f]}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-3">
        {n("minParticipants", "Min players", r?.minParticipants ?? 2, "Multiplayer and team formats")}
        {n("maxParticipants", "Max players", r?.maxParticipants ?? 8)}
        {n("minTeams", "Min teams", r?.minTeams ?? 2)}
        {n("maxTeams", "Max teams", r?.maxTeams ?? 2)}
        {n("minTeamSize", "Min team size", r?.minTeamSize ?? 1)}
        {n("maxTeamSize", "Max team size", r?.maxTeamSize ?? 4)}
      </div>
      <div className="flex flex-wrap gap-3">
        {n("scoreMin", "Min score", r?.scoreMin)}
        {n("scoreMax", "Max score", r?.scoreMax)}
        {n("decimals", "Decimals", r?.decimals ?? 0)}
        <label className="flex flex-col gap-1 text-xs text-fg-2">Unit<input name="unit" defaultValue={r?.unit ?? ""} maxLength={16} className="h-8 w-24 rounded-md border border-line bg-bg-2 px-2 text-[13px]" /></label>
        <label className="flex flex-col gap-1 text-xs text-fg-2">Score label<input name="scoreLabel" defaultValue={r?.labels.score ?? ""} maxLength={32} className="h-8 w-28 rounded-md border border-line bg-bg-2 px-2 text-[13px]" /></label>
        <label className="flex flex-col gap-1 text-xs text-fg-2">Time label<input name="timeLabel" defaultValue={r?.labels.time ?? ""} maxLength={32} className="h-8 w-28 rounded-md border border-line bg-bg-2 px-2 text-[13px]" /></label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {box("scoreRequired", "Scores required", r?.scoreRequired ?? false)}
        {box("allowDraws", "Draws / tied placements permitted", r?.allowDraws ?? false)}
        {box("trackAbsolutePosition", "Record in-game positions (CPU players excluded)", r?.trackAbsolutePosition ?? false)}
        {box("pairwiseFromPlacements", "Placements generate head-to-head outcomes", r?.pairwiseFromPlacements ?? true)}
        {box("contributesToRatings", "Contributes to ratings", r?.contributesToRatings ?? true)}
        {box("contributesToRecords", "Contributes to records and personal bests", r?.contributesToRecords ?? true)}
        {box("establishesRecords", "Establishes house records", r?.establishesRecords ?? true)}
        {box("countsInHeadToHead", "Counts toward the general head-to-head", r?.countsInHeadToHead ?? true)}
        {box("hideInEntry", "Hidden when adding results (entered through a session)", r?.hideInEntry ?? false)}
        {box("requireRecordProof", "New records need a photo (time trials and high scores)", r?.requireRecordProof ?? defaults?.requireRecordProof ?? false)}
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-xs text-fg-2">Multiplayer order from
          <select name="placementFrom" defaultValue={r?.placementFrom ?? "order"} className="h-8 rounded-md border border-line bg-bg-2 px-2 text-[13px]"><option value="order">Finishing order</option><option value="score">Total points (e.g. VS)</option></select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-fg-2" title="For a session ranked by race wins: the slug of the category that stores its races">Session races category
          <input name="sessionRacesCategory" defaultValue={r?.sessionRacesCategory ?? ""} placeholder="e.g. hot-seat-races" maxLength={60} className="h-8 w-40 rounded-md border border-line bg-bg-2 px-2 text-[13px]" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-fg-2">Rating pool
          <select name="ratingScope" defaultValue={r?.ratingScope ?? "game"} className="h-8 rounded-md border border-line bg-bg-2 px-2 text-[13px]"><option value="game">Shared with game</option><option value="category">This category only</option></select>
        </label>
        {n("kFactor", "K-factor", r?.kFactor ?? 32)}
        {n("provisionalContests", "Provisional until", r?.provisionalContests ?? 5)}
        {n("minContestsForRanking", "Ranked after", r?.minContestsForRanking ?? 3)}
      </div>
      <p className="text-xs text-fg-3">Head-to-head and outcome-only always take two players; high score, low score and fastest time take one player per result.</p>
    </div>
  );
}
