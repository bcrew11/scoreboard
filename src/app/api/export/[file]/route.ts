import { NextResponse } from "next/server";
import { loadData } from "@/lib/data/load";
import { getViewer } from "@/lib/data/viewer";
import { buildSnapshot } from "@/lib/domain/engine";
import { playerStats } from "@/lib/domain/stats";
import { createClient } from "@/lib/supabase/server";

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Neutralize spreadsheet formula injection and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const toCsv = (rows: Record<string, unknown>[]) => {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]!);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
};

/** Administrator data export. Reads through the signed-in client, so RLS applies as well. */
export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) return new NextResponse("Forbidden", { status: 403 });
  const { file } = await params;
  const { dataset: d, raw } = await loadData();
  const names = buildSnapshot(d).names;
  const stamp = new Date().toISOString().slice(0, 10);
  let body: string, type = "text/csv; charset=utf-8";
  switch (file) {
    case "results.csv":
      body = toCsv(d.results.flatMap((r) => r.participants.map((p) => ({
        result_id: r.id, status: r.status, played_at: r.playedAt, submitted_at: r.submittedAt, game: names.game(r.gameId), category: names.category(r.categoryId),
        rule_version: r.ruleVersion, player: names.player(p.playerId), team: p.teamIndex, placement: p.placement, in_game_position: p.absolutePosition,
        score: p.score, time_ms: p.timeMs, team_score: r.teams.find((t) => t.teamIndex === p.teamIndex)?.score ?? "", notes: r.notes ?? "",
      }))));
      break;
    case "player-stats.csv": {
      const snap = buildSnapshot(d);
      body = toCsv(d.players.flatMap((p) => [null, ...d.games.map((g) => g.id)].map((gid) => {
        const s = playerStats(gid ? snap.allContests.filter((c) => c.gameId === gid) : snap.allContests, p.id);
        return { player: p.displayName, game: gid ? names.game(gid) : "All games", contests: s.contests, attempts: s.attempts, wins: s.wins, losses: s.losses, draws: s.draws,
          win_pct: s.winPct ?? "", first_places: s.firsts, podiums: s.podiums, avg_placement: s.avgPlacement ?? "", pairwise_wins: s.pairwiseWins, pairwise_losses: s.pairwiseLosses,
          longest_win_streak: s.longestWinStreak };
      }).filter((r) => r.contests + r.attempts > 0)));
      break;
    }
    case "standings.csv":
      body = toCsv(buildSnapshot(d).standings.map((r) => ({ rank: r.rank ?? "", player: names.player(r.playerId), score: r.score ?? "", eligible: r.eligible, reason: r.reason ?? "", games: r.gamesCounted, contests: r.totalContests,
        ...Object.fromEntries(r.contributions.map((c) => [names.game(c.gameId), c.score.toFixed(2)])) })));
      break;
    case "records.csv":
      body = toCsv(buildSnapshot(d).records.records.flatMap((r) => r.history.map((h) => ({ record: r.key, type: r.type, game: names.game(r.gameId), category: r.categoryId ? names.category(r.categoryId) : "",
        value: h.value, holders: h.holders.map((x) => names.player(x.playerId)).join("; "), established_at: new Date(h.establishedAt).toISOString(), broken_at: h.brokenAt ? new Date(h.brokenAt).toISOString() : "", improvement: h.improvement ?? "" }))));
      break;
    case "full.json": {
      const supabase = await createClient();
      const { data: settings } = await supabase.from("app_settings").select("*").single();
      body = JSON.stringify({ exportedAt: new Date().toISOString(), schema: "scoreboard/1", settings, ...raw }, null, 2);
      type = "application/json";
      break;
    }
    default:
      return new NextResponse("Not found", { status: 404 });
  }
  return new NextResponse(body, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="scoreboard-${stamp}-${file}"`, "Cache-Control": "no-store" } });
}
