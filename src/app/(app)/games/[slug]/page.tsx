import { requestNow } from "@/lib/time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Filters } from "@/components/layout/filters";
import { formatBadge, SoloLeaderboard, VersusLeaderboard } from "@/components/stats/category-boards";
import { CategoryHeadToHead } from "@/components/stats/category-head-to-head";
import { GameHeadToHead } from "@/components/stats/game-head-to-head";
import { recordCategoryIds, recordsHeldBoard, RecordsHeldTable } from "@/components/stats/records-held";
import { ResultList } from "@/components/stats/result-list";
import { AddResultButton } from "@/components/entry/add-result-button";
import { LinkTabs } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/empty";
import { PageHeader, Panel } from "@/components/ui/panel";
import { Stat } from "@/components/ui/stat";
import { loadData } from "@/lib/data/load";
import { parseStoredRules } from "@/lib/data/mappers";
import { requireViewer } from "@/lib/data/viewer";
import { buildSnapshot, filterContests } from "@/lib/domain/engine";
import { formatDate, formatDuration } from "@/lib/domain/format";
import { FORMAT_LABELS, isSoloFormat } from "@/lib/domain/rules";
import { ratingLeaderboard } from "@/lib/domain/standings";
import { one, parseFilter, playerById, recordScope, recordTitle, recordValue, type SearchParams } from "@/lib/view";

export default async function GamePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SearchParams }) {
  const viewer = await requireViewer();
  const { slug } = await params;
  const sp = await searchParams;
  const { dataset: d, raw } = await loadData();
  const game = d.games.find((g) => g.slug === slug);
  if (!game) notFound();
  const pf = parseFilter({ ...sp, game: slug, category: undefined }, d);
  const snap = buildSnapshot(d, pf.filter);
  const cats = d.categories.filter((c) => c.gameId === game.id && (!c.archived || snap.allContests.some((x) => x.categoryId === c.id)));
  const catSlug = one(sp.cat);
  const cat = cats.find((c) => c.slug === catSlug) ?? null;
  const player = playerById(d);
  const tz = viewer.settings.timezone;
  const currentRules = (id: string) => {
    const row = raw.categories.find((c) => c.id === id)!;
    const v = raw.versions.find((x) => x.category_id === id && x.version === row.current_version)!;
    return { rules: parseStoredRules(v.rules), version: v.version };
  };
  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" && k !== "cat" ? [[k, v]] : [])));
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return `?${p.toString()}`;
  };
  const looseCats = cats.filter((c) => !c.groupLabel);
  const groups = [...new Map([...cats].filter((c) => c.groupLabel).sort((a, b) => (b.groupOrder ?? 0) - (a.groupOrder ?? 0)).map((c) => [c.groupLabel!, true])).keys()];
  const tabCats = [...looseCats, ...(cat?.groupLabel ? [cat] : [])];
  const h2hView = catSlug === "h2h";
  const tabs = [{ label: "Overview", value: "overview", href: `/games/${slug}${qs({})}` }, { label: "Head-to-head", value: "h2h", href: `/games/${slug}${qs({ cat: "h2h" })}` }, ...tabCats.map((c) => ({ label: c.name, value: c.slug, href: `/games/${slug}${qs({ cat: c.slug })}` }))];
  const gameContests = snap.contests.filter((c) => c.gameId === game.id);
  // Record-chasing games (Trackmania) lead with who holds the most records.
  const recordsFocus = groups.length > 0;
  const catIdSet = new Set(cats.map((c) => c.id));
  const recordsBoard = recordsFocus ? recordsHeldBoard(snap, new Set([...recordCategoryIds(snap)].filter((id) => catIdSet.has(id)))) : [];
  const playedLabel = slug === "trackmania" ? "Tracks driven" : "Categories played";
  const records = snap.records.records.filter((r) => r.gameId === game.id && (!cat || r.categoryId === cat.id || r.categoryId === null));

  return (
    <>
      <PageHeader title={game.name} description={pf.allTime ? undefined : pf.label} actions={viewer.isMember && <AddResultButton categoryId={cat?.id} />}>
        <Filters d={d} show={["range", "player"]} />
      </PageHeader>
      <div className="mb-4"><LinkTabs tabs={tabs} param="cat" /></div>

      {h2hView ? (
        <GameHeadToHead d={d} snap={snap} cats={cats} gameSlug={slug} viewerPlayerId={viewer.playerId} label={game.slug === "trackmania" ? "Track" : game.name} recordsFirst={recordsFocus} />
      ) : !cat ? (
        <div className="grid gap-4 lg:grid-cols-12">
          {recordsFocus && (
            <Panel className="lg:col-span-12" title="Most records" note="Current house records; a tied record counts for each holder" bodyClassName="px-4 pb-2 pt-1">
              <RecordsHeldTable d={d} board={recordsBoard} viewerPlayerId={viewer.playerId} playedLabel={playedLabel} />
            </Panel>
          )}
          <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-4 md:grid-cols-4 lg:col-span-12">
            <Stat label="Results" value={gameContests.length} size="lg" sub={pf.label} />
            <Stat label="Categories" value={cats.length} />
            <Stat label="Players" value={new Set(gameContests.flatMap((c) => c.sides.flatMap((s) => s.playerIds))).size} />
            <Stat label="Last played" text={gameContests.length ? formatDate(gameContests[gameContests.length - 1]!.playedAt, tz) : "—"} />
          </div>
          {groups.length > 0 && (
            <Panel className="lg:col-span-12" title="Tracks" note="Select a track to see its leaderboard. Tiles show the house record.">
              <div className="flex flex-col gap-2">
                {groups.map((g, gi) => {
                  const tracks = cats.filter((c) => c.groupLabel === g).sort((a, b) => a.displayOrder - b.displayOrder);
                  const setCount = tracks.filter((t) => snap.records.records.some((r) => r.key === `best:${t.id}`)).length;
                  return (
                    <details key={g} open={gi === 0} className="group rounded-md border border-line">
                      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 hover:bg-hover/50">
                        <span className="text-sm font-medium">{g}</span>
                        <span className="text-xs text-fg-3">{setCount} of {tracks.length} tracks with a record</span>
                      </summary>
                      <div className="grid grid-cols-3 gap-1.5 border-t border-line p-2 sm:grid-cols-5 lg:grid-cols-9">
                        {tracks.map((t) => {
                          const rec = snap.records.records.find((r) => r.key === `best:${t.id}`);
                          return (
                            <Link key={t.id} prefetch={false} href={`/games/${slug}${qs({ cat: t.slug })}`} className="flex min-w-0 flex-col rounded-md border border-line bg-bg-2 px-2 py-1.5 hover:border-line-strong hover:bg-hover">
                              <span className="num text-sm font-semibold">{t.name.split(" - ").pop()}</span>
                              <span className={`num truncate text-xs ${rec ? "text-accent" : "text-fg-3"}`}>{rec ? recordValue(rec, rec.current.value, d) : "—"}</span>
                              <span className="truncate text-[11px] text-fg-3">{rec ? rec.current.holders.map((h) => player(h.playerId)?.displayName).join(", ") : "No record"}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </details>
                  );
                })}
              </div>
            </Panel>
          )}
          {(looseCats.length > 0 || groups.length === 0) && <Panel className="lg:col-span-7" title="Categories" bodyClassName="p-0">
            {cats.length === 0 ? <EmptyState title="No categories">An administrator can add categories for this game.</EmptyState> : (
              <ul className="divide-y divide-line">
                {(groups.length ? looseCats : cats).map((c) => {
                  const cs = gameContests.filter((x) => x.categoryId === c.id);
                  const r = currentRules(c.id);
                  const rec = snap.records.records.find((x) => x.key === `best:${c.id}`);
                  const lead = ratingLeaderboard(snap.careerRatings, `cat:${c.id}`)[0];
                  return (
                    <li key={c.id}>
                      <Link href={`/games/${slug}${qs({ cat: c.slug })}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-hover/60">
                        <div className="min-w-0">
                          <div className="text-sm">{c.name}{c.archived && <span className="ml-2 text-xs text-fg-3">Archived</span>}</div>
                          <div className="text-xs text-fg-3">{FORMAT_LABELS[r.rules.format]} · {cs.length} result{cs.length === 1 ? "" : "s"}{r.version > 1 ? ` · rules v${r.version}` : ""}</div>
                        </div>
                        <div className="text-right text-xs text-fg-2">
                          {rec ? <><span className="num text-sm text-accent">{recordValue(rec, rec.current.value, d)}</span><div>{rec.current.holders.map((h) => player(h.playerId)?.displayName).join(", ")}</div></>
                            : lead && !lead.provisional ? <>{player(lead.playerId)?.displayName} <span className="num">{Math.round(lead.rating)}</span></> : null}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>}
          <Panel className="lg:col-span-5" title="Game ratings" note="Career">
            {ratingLeaderboard(snap.careerRatings, `game:${game.id}`).length === 0 ? <EmptyState title="No game-wide rating">Categories in this game are rated separately, or no rated results yet.</EmptyState> : (
              <ol className="flex flex-col gap-2 text-[13px]">
                {ratingLeaderboard(snap.careerRatings, `game:${game.id}`).map((r, i) => (
                  <li key={r.playerId} className="flex justify-between"><span><span className="num mr-3 text-fg-3">{i + 1}</span>{player(r.playerId)?.displayName}</span><span className="num">{Math.round(r.rating)}{r.provisional && <span className="ml-1 text-[10px] text-fg-3">P</span>}</span></li>
                ))}
              </ol>
            )}
          </Panel>
          <Panel className="lg:col-span-7" title="Recent results"><ResultList contests={pf.player ? filterContests(gameContests, { playerId: pf.player.id }) : gameContests} names={snap.names} showGame={false} timeZone={tz} limit={12} /></Panel>
          <Panel className="lg:col-span-5" title="Records" note={records.length > 12 ? "Most recent" : undefined}><RecordList records={[...records].sort((a, b) => b.current.establishedAt - a.current.establishedAt).slice(0, 12)} snap={snap} d={d} tz={tz} /></Panel>
        </div>
      ) : (() => {
        const r = currentRules(cat.id);
        const rules = r.rules;
        const cs = gameContests.filter((x) => x.categoryId === cat.id);
        const solo = isSoloFormat(rules.format);
        const pool = rules.ratingScope === "category" ? `cat:${cat.id}` : `game:${game.id}`;
        return (
          <div className="grid gap-4 lg:grid-cols-12">
            <Panel className="lg:col-span-12" title={cat.name} action={formatBadge(rules)} bodyClassName="px-4 pb-3 pt-1">
              {solo
                ? <SoloLeaderboard d={d} snap={snap} categoryId={cat.id} rules={rules} minAttempts={rules.minContestsForRanking} timeZone={tz} highlight={pf.player?.id ?? viewer.playerId} />
                : <VersusLeaderboard d={d} snap={snap} pool={pool} contests={cs} rules={rules} minContests={rules.minContestsForRanking} highlight={pf.player?.id ?? viewer.playerId} />}
            </Panel>
            {!solo && (
              <Panel className="lg:col-span-12" title="Player vs player" note={rules.countsInHeadToHead ? undefined : "Kept separate from the general head-to-head"}>
                <CategoryHeadToHead d={d} contests={cs} gameSlug={slug} highlight={viewer.playerId} />
              </Panel>
            )}
            <Panel className="lg:col-span-7" title={solo ? "Recent attempts" : "Recent results"}><ResultList contests={pf.player ? filterContests(cs, { playerId: pf.player.id }) : cs} names={snap.names} showGame={false} timeZone={tz} limit={15} /></Panel>
            <Panel className="lg:col-span-5" title="Records"><RecordList records={records} snap={snap} d={d} tz={tz} /></Panel>
          </div>
        );
      })()}
    </>
  );
}

function RecordList({ records, snap, d, tz }: { records: ReturnType<typeof buildSnapshot>["records"]["records"]; snap: ReturnType<typeof buildSnapshot>; d: Parameters<typeof recordValue>[2]; tz: string }) {
  const player = playerById(d);
  if (!records.length) return <EmptyState title="No records yet" />;
  return (
    <ul className="divide-y divide-line/70">
      {records.map((r) => (
        <li key={r.key} className="py-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[13px]">{recordTitle(r, snap.names)} <span className="text-fg-3">· {recordScope(r, snap.names)}</span></span>
            <span className="num font-semibold text-accent">{recordValue(r, r.current.value, d)}</span>
          </div>
          <div className="mt-0.5 text-xs text-fg-3">
            {r.current.holders.map((h) => player(h.playerId)?.displayName).join(", ")}{r.current.holders.length > 1 && " (tied)"} · {formatDate(r.current.establishedAt, tz)} · held {formatDuration(requestNow() - r.current.establishedAt)}
          </div>
        </li>
      ))}
    </ul>
  );
}
