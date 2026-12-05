"use client";
import { Camera, Check, ChevronLeft, RotateCcw, Star, Undo2, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { submitResult, voidResult, type SubmitInput } from "@/lib/actions/results";
import { FORMAT_LABELS, isSoloFormat, setsOrTiesRecord } from "@/lib/domain/rules";
import { compressImage } from "@/lib/image";
import { getBrowserClient } from "@/lib/supabase/client";
import { formatNumber, formatTime, ordinal } from "@/lib/domain/format";
import { useOnline } from "@/lib/hooks/use-online";
import { resolveSubmission, type SubmissionParticipant, type SubmissionTeam } from "@/lib/domain/normalize";
import { Avatar } from "../ui/bits";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Textarea } from "../ui/fields";
import type { EntryCategory, EntryData, OpenOptions } from "./add-result-context";
import { Chip, NumberStepper, TimeInput } from "./inputs";
import * as local from "./local";
import { PlacementList, type PlacementRow } from "./placement-list";

const TEAM_NAMES = ["A", "B", "C", "D"];

export function AddResultForm({ data, options, onDone }: { data: EntryData; options: OpenOptions; onDone: () => void }) {
  const router = useRouter();
  const allCats = useMemo(() => data.games.flatMap((g) => g.categories), [data.games]);
  const players = useMemo(() => new Map(data.players.map((p) => [p.id, p])), [data.players]);
  const preset = options.categoryId ? allCats.find((c) => c.id === options.categoryId) : undefined;

  const [gameId, setGameId] = useState<string | null>(preset?.gameId ?? null);
  const [category, setCategory] = useState<EntryCategory | null>(preset ?? null);
  const [selected, setSelected] = useState<string[]>(options.playerIds ?? []);
  const [scores, setScores] = useState<Record<string, number | null>>({});
  const [times, setTimes] = useState<Record<string, number | null>>({});
  const [winner, setWinner] = useState<string | "draw" | null>(null);
  const [orderState, setOrder] = useState<PlacementRow[]>([]);
  const [teamState, setTeams] = useState<Record<string, number>>({});
  const [teamScores, setTeamScores] = useState<Record<number, number | null>>({});
  const [teamWinner, setTeamWinner] = useState<number | "draw" | null>(null);
  const [notes, setNotes] = useState("");
  const [playedAt, setPlayedAt] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [children, setChildren] = useState<string[]>([]);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ ids: string[]; status: string } | null>(null);
  // Several races in one session (finishing-order categories): race 1 uses `order`, the rest live here.
  const [extraRaces, setExtraRaces] = useState<{ key: string; rows: PlacementRow[] }[]>([]);
  const [race1Key, setRace1Key] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const online = useOnline();
  // This form only renders in the browser (inside the entry sheet), so local storage is available.
  const [recent] = useState<string[]>(() => local.recentGames());
  const [favs, setFavs] = useState<string[]>(() => local.favoriteCategories());
  const [maxPlayedAt] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));

  const rules = category?.rules;
  const fmt = rules?.format;
  const solo = fmt ? isSoloFormat(fmt) : false;
  const twoPlayer = fmt === "head_to_head" || fmt === "outcome_only";

  // Selecting a category restores the last group used for it (e.g. the same four Mario Kart players).
  const chooseCategory = (c: EntryCategory) => {
    setCategory(c);
    setError(null);
    if (options.playerIds?.length) return;
    const group = local.lastGroup(c.id).filter((id) => players.has(id));
    if (isSoloFormat(c.rules.format)) setSelected(data.myPlayerId ? [data.myPlayerId] : group.slice(0, 1));
    else if (group.length) setSelected(group.slice(0, c.rules.maxParticipants));
    else setSelected(data.myPlayerId ? [data.myPlayerId] : []);
  };

  // The finishing order and team assignments follow the selected players.
  const order = useMemo(() => {
    const kept = orderState.filter((r) => selected.includes(r.playerId));
    const added = selected.filter((id) => !kept.some((r) => r.playerId === id)).map((id) => ({ playerId: id, absolutePosition: null, score: null }));
    return [...kept, ...added];
  }, [orderState, selected]);
  const teams = useMemo(() => {
    const next: Record<string, number> = {};
    selected.forEach((id, i) => { next[id] = teamState[id] ?? (i % 2); });
    return next;
  }, [teamState, selected]);

  const togglePlayer = (id: string) => {
    setError(null);
    setSelected((s) => {
      if (s.includes(id)) return s.filter((x) => x !== id);
      if (!rules) return s;
      if (solo) return [id];
      if (s.length >= rules.maxParticipants) return twoPlayer ? [s[1]!, id] : s;
      return [...s, id];
    });
  };

  const syncRows = (rows: PlacementRow[]) => {
    const kept = rows.filter((r) => selected.includes(r.playerId));
    return [...kept, ...selected.filter((id) => !kept.some((r) => r.playerId === id)).map((id) => ({ playerId: id, absolutePosition: null, score: null }))];
  };
  const rowsToParticipants = (rows: PlacementRow[]): SubmissionParticipant[] => {
    const allAbs = Boolean(rules?.trackAbsolutePosition) && rows.length > 0 && rows.every((r) => r.absolutePosition != null);
    return rows.map((r, i) => ({ playerId: r.playerId, placement: allAbs ? null : i + 1, absolutePosition: r.absolutePosition, score: r.score }));
  };

  const build = (): { participants: SubmissionParticipant[]; teams: SubmissionTeam[] } => {
    if (!rules) return { participants: [], teams: [] };
    if (fmt === "fastest_time") return { participants: selected.map((id) => ({ playerId: id, timeMs: times[id] ?? null })), teams: [] };
    if (fmt === "highest_score" || fmt === "lowest_score") return { participants: selected.map((id) => ({ playerId: id, score: scores[id] ?? null })), teams: [] };
    if (twoPlayer) {
      return {
        teams: [],
        participants: selected.map((id) => ({
          playerId: id,
          score: fmt === "head_to_head" ? scores[id] ?? null : null,
          placement: winner == null ? null : winner === "draw" ? 1 : winner === id ? 1 : 2,
        })),
      };
    }
    if (fmt === "multiplayer_placement" && rules.placementFrom === "score") {
      return { teams: [], participants: selected.map((id) => ({ playerId: id, score: scores[id] ?? null })) };
    }
    if (fmt === "multiplayer_placement") return { teams: [], participants: rowsToParticipants(order) };
    const teamIdx = [...new Set(selected.map((id) => teams[id] ?? 0))].sort();
    return {
      participants: selected.map((id) => ({ playerId: id, teamIndex: teams[id] ?? 0 })),
      teams: teamIdx.map((t) => ({
        teamIndex: t,
        score: teamScores[t] ?? null,
        placement: teamWinner == null ? null : teamWinner === "draw" ? 1 : teamWinner === t ? 1 : 2,
      })),
    };
  };

  const built = build();
  const resolution = rules && selected.length ? resolveSubmission(rules, built.participants, built.teams) : null;
  // Session categories (Hot Seat): races are entered here and saved to their own category,
  // then the session is saved ranked by race wins, with the races linked to it.
  const racesCategory = rules?.sessionRacesCategory && category
    ? data.games.find((g) => g.id === category.gameId)?.categories.find((c) => c.slug === rules.sessionRacesCategory) ?? null
    : null;
  const isSession = Boolean(racesCategory);
  const raceRules = isSession ? racesCategory!.rules : rules;
  const multiRace = isSession || (extraRaces.length > 0 && fmt === "multiplayer_placement" && rules?.placementFrom !== "score");
  const races = multiRace ? [{ key: isSession ? race1Key : key, rows: order }, ...extraRaces.map((r) => ({ key: r.key, rows: syncRows(r.rows) }))] : [];
  const raceResolutions = races.map((r) => resolveSubmission(raceRules!, rowsToParticipants(r.rows), []));
  const raceError = raceResolutions.findIndex((r) => !r.ok);
  const sessionWins = new Map<string, number>();
  for (const r of raceResolutions) if (r.ok) for (const p of r.value.participants) if (p.placement === 1) sessionWins.set(p.playerId, (sessionWins.get(p.playerId) ?? 0) + 1);
  const sessionLeaders = (() => {
    const max = Math.max(0, ...sessionWins.values());
    return max > 0 ? selected.filter((id) => sessionWins.get(id) === max).map((id) => players.get(id)?.name) : [];
  })();
  const raceWinners = raceResolutions.map((r) => (r.ok ? r.value.participants.filter((p) => p.placement === 1).map((p) => players.get(p.playerId)?.name).join(" & ") : "?"));
  const soloValue = solo && selected[0] ? (fmt === "fastest_time" ? times[selected[0]] : scores[selected[0]]) ?? null : null;
  const needsProof = Boolean(rules?.requireRecordProof && category && soloValue != null && setsOrTiesRecord(fmt!, soloValue, data.recordBests[category.id] ?? null));

  const linkable = useMemo(() => {
    if (!category || fmt !== "multiplayer_placement") return [];
    const set = [...selected].sort().join();
    return data.linkable.filter((l) => l.gameId === category.gameId && l.categoryId !== category.id && [...l.playerIds].sort().join() === set);
  }, [data.linkable, category, fmt, selected]);

  const reset = (keepPlayers: boolean) => {
    setScores({}); setTimes({}); setWinner(null); setTeamScores({}); setTeamWinner(null); setNotes(""); setChildren([]); setPhoto(null);
    setOrder(order.map((r) => ({ ...r, absolutePosition: null, score: null })));
    if (!keepPlayers) setSelected([]);
    setExtraRaces([]);
    setKey(crypto.randomUUID());
    setRace1Key(crypto.randomUUID());
    setDone(null);
    setError(null);
  };

  /** Save every race of the session in order, each as its own result with its own idempotency key. */
  const submitRaces = (another: boolean) => {
    if (!category || raceError !== -1) return;
    setError(null);
    const n = races.length;
    start(async () => {
      const base = playedAt ? new Date(playedAt).getTime() : new Date().getTime() - (n - 1) * 1000;
      const ids: string[] = [];
      let status = "official";
      for (let i = 0; i < n; i++) {
        const res = await submitResult({
          categoryId: isSession ? racesCategory!.id : category.id,
          participants: rowsToParticipants(races[i]!.rows),
          teams: [],
          notes: notes.trim() || undefined,
          idempotencyKey: races[i]!.key,
          // One second apart so the races keep their order in streaks and ratings.
          playedAt: new Date(base + i * 1000).toISOString(),
        });
        if (!res.ok) {
          setError(`${i > 0 ? `Races 1–${i} were saved. ` : ""}Race ${i + 1}: ${res.error} Submitting again will not duplicate the saved races.`);
          router.refresh();
          return;
        }
        ids.push(res.data.id);
        status = res.data.status;
      }
      if (isSession) {
        // Session result: each player's number of race wins; the most wins takes the session.
        const session = await submitResult({
          categoryId: category.id,
          participants: selected.map((id) => ({ playerId: id, score: sessionWins.get(id) ?? 0 })),
          teams: [],
          notes: notes.trim() || undefined,
          idempotencyKey: key,
          playedAt: new Date(base + n * 1000).toISOString(),
          childResultIds: ids,
        });
        if (!session.ok) {
          setError(`All ${n} races were saved, but the session could not be: ${session.error} Submitting again will not duplicate the races.`);
          router.refresh();
          return;
        }
        ids.unshift(session.data.id);
        status = session.data.status;
      }
      local.pushRecentGame(category.gameId);
      local.saveGroup(category.id, selected);
      local.pushOpponents(selected.filter((id) => id !== data.myPlayerId));
      router.refresh();
      if (another) reset(true);
      else setDone({ ids, status });
    });
  };

  const submit = (another: boolean) => {
    if (multiRace) return submitRaces(another);
    if (!category || !resolution?.ok) return;
    setError(null);
    const payload: SubmitInput = {
      categoryId: category.id,
      participants: built.participants,
      teams: built.teams,
      notes: notes.trim() || undefined,
      idempotencyKey: key,
      playedAt: playedAt ? new Date(playedAt).toISOString() : null,
      tournamentMatchId: options.tournamentMatchId ?? null,
      childResultIds: children.length ? children : undefined,
    };
    start(async () => {
      if (needsProof) {
        if (!photo) { setError("This is a new record. Attach a photo of it to submit."); return; }
        const path = `${data.userId}/${key}.jpg`;
        const { error: upErr } = await getBrowserClient().storage.from("proofs").upload(path, photo.blob, { upsert: true, contentType: "image/jpeg" });
        if (upErr) { setError(`The photo could not be uploaded: ${upErr.message}`); return; }
        payload.proofPath = path;
      }
      const res = await submitResult(payload);
      if (!res.ok) { setError(res.error); return; }
      local.pushRecentGame(category.gameId);
      local.saveGroup(category.id, selected);
      local.pushOpponents(selected.filter((id) => id !== data.myPlayerId));
      router.refresh();
      if (another) reset(true);
      else setDone({ ids: [res.data.id], status: res.data.status });
    });
  };

  const undo = () => {
    if (!done) return;
    start(async () => {
      for (const id of done.ids) {
        const res = await voidResult(id, "Undone by submitter");
        if (!res.ok) { setError(res.error); return; }
      }
      router.refresh();
      reset(true);
    });
  };

  // ---------------------------------------------------------------- confirmation
  if (done) {
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center" aria-live="polite">
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line"><Check size={20} /></span>
        <div>
          <p className="font-medium">{done.status === "pending" ? "Submitted for confirmation" : isSession ? `Session recorded · ${done.ids.length - 1} race${done.ids.length === 2 ? "" : "s"}` : done.ids.length > 1 ? `${done.ids.length} races recorded` : "Result recorded"}</p>
          <p className="mt-1 text-sm text-fg-2">{category?.name} · {done.ids.length > 1 ? `Winners: ${raceWinners.join(", ")}` : preview(resolution, players, rules?.decimals ?? 0)}</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
          <Button size="lg" variant="primary" onClick={() => reset(true)}><RotateCcw size={16} />{twoPlayer ? "Rematch" : "Add another"}</Button>
          <Button size="lg" onClick={() => reset(false)}>New players</Button>
          <Button size="lg" onClick={undo} disabled={pending}><Undo2 size={16} />{done.ids.length > 1 ? "Undo all" : "Undo"}</Button>
          <Button size="lg" variant="ghost" onClick={onDone}>Done</Button>
        </div>
        {error && <p role="alert" className="text-sm">{error}</p>}
      </div>
    );
  }

  // ---------------------------------------------------------------- game and category
  const orderedGames = [...data.games].sort((a, b) => {
    const ra = recent.indexOf(a.id), rb = recent.indexOf(b.id);
    return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb);
  });
  const game = data.games.find((g) => g.id === gameId);
  const favCats = allCats.filter((c) => favs.includes(c.id));

  if (!category) {
    return (
      <div className="flex flex-col gap-5 pb-2">
        {!game && favCats.length > 0 && (
          <Section label="Favorites">
            <div className="flex flex-wrap gap-2">
              {favCats.map((c) => <Chip key={c.id} onClick={() => { setGameId(c.gameId); chooseCategory(c); }}>{data.games.find((g) => g.id === c.gameId)?.name} · {c.name}</Chip>)}
            </div>
          </Section>
        )}
        {!game ? (
          <Section label="Game">
            {orderedGames.length === 0 ? <p className="text-sm text-fg-2">No games yet. An administrator can add games in Administration.</p> : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {orderedGames.map((g) => (
                  <button key={g.id} type="button" onClick={() => { setGameId(g.id); setGroup(null); if (g.categories.length === 1) chooseCategory(g.categories[0]!); }}
                    disabled={g.categories.length === 0}
                    className="flex h-14 items-center rounded-md border border-line bg-bg-2 px-3 text-left text-sm hover:bg-hover disabled:opacity-40">
                    {g.name}
                  </button>
                ))}
              </div>
            )}
          </Section>
        ) : (
          <Section label={game.name} back={() => { setGameId(null); setGroup(null); }}>
            {(() => {
              const loose = game.categories.filter((c) => !c.group && !c.rules.hideInEntry);
              const groups = [...new Map(game.categories.filter((c) => c.group).sort((a, b) => b.groupOrder - a.groupOrder).map((c) => [c.group!, c.groupOrder])).keys()];
              const active = group && groups.includes(group) ? group : groups[0] ?? null;
              return (
                <div className="flex flex-col gap-4">
                  {loose.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      {loose.map((c) => (
                        <div key={c.id} className="flex items-center gap-1">
                          <button type="button" onClick={() => chooseCategory(c)} className="flex h-12 flex-1 items-center justify-between rounded-md border border-line bg-bg-2 px-3 text-left text-sm hover:bg-hover">
                            <span>{c.name}</span><span className="text-xs text-fg-3">{FORMAT_LABELS[c.rules.format]}</span>
                          </button>
                          <button type="button" aria-label={favs.includes(c.id) ? `Remove ${c.name} from favorites` : `Add ${c.name} to favorites`} aria-pressed={favs.includes(c.id)}
                            onClick={() => { local.toggleFavoriteCategory(c.id); setFavs(local.favoriteCategories()); }} className="p-3 text-fg-3 hover:text-fg">
                            <Star size={16} fill={favs.includes(c.id) ? "currentColor" : "none"} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {active && (
                    <div className="flex flex-col gap-2.5">
                      <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Campaign">
                        {groups.map((g) => <Chip key={g} selected={g === active} onClick={() => setGroup(g)} className="shrink-0">{g}</Chip>)}
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {game.categories.filter((c) => c.group === active).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((c) => {
                          const best = data.recordBests[c.id];
                          return (
                            <button key={c.id} type="button" onClick={() => chooseCategory(c)} aria-label={c.name}
                              className="flex aspect-square flex-col items-center justify-center rounded-md border border-line bg-bg-2 hover:bg-hover active:scale-[0.97]">
                              <span className="num text-base font-semibold">{c.name.split(" - ").pop()}</span>
                              <span className="num text-[10px] text-fg-3">{best != null ? formatTime(best) : "—"}</span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-xs text-fg-3">Each tile shows the current house record.</p>
                    </div>
                  )}
                </div>
              );
            })()}
          </Section>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- players and scores
  const opponents = local.recentOpponents();
  const sortedPlayers = [...data.players].sort((a, b) => {
    const score = (id: string) => (id === data.myPlayerId ? -1 : opponents.indexOf(id) === -1 ? 99 : opponents.indexOf(id));
    return score(a.id) - score(b.id);
  });
  const scoreLabel = rules!.labels.score ?? (rules!.unit || "Score");
  const canSubmit = (multiRace ? raceError === -1 : Boolean(resolution?.ok)) && online && !pending && (!needsProof || Boolean(photo));

  return (
    <div className="flex flex-col gap-5 pb-2">
      <Section label={`${data.games.find((g) => g.id === category.gameId)?.name} · ${category.name}`} back={options.categoryId ? undefined : () => { setCategory(null); }}>
        <p className="-mt-1 text-xs text-fg-3">
          {FORMAT_LABELS[fmt!]}
          {twoPlayer ? " · two players" : solo ? " · one player" : ` · ${rules!.minParticipants}–${rules!.maxParticipants} players`}
        </p>
      </Section>

      <Section label={solo ? "Player" : "Players"}>
        <div className="flex flex-wrap gap-2">
          {sortedPlayers.map((p) => (
            <Chip key={p.id} selected={selected.includes(p.id)} onClick={() => togglePlayer(p.id)} disabled={Boolean(options.playerIds)}>
              <Avatar name={p.name} url={p.avatarUrl} size={20} />{p.name}
            </Chip>
          ))}
        </div>
      </Section>

      {selected.length > 0 && (
        <Section label={solo ? (fmt === "fastest_time" ? rules!.labels.time ?? "Time" : scoreLabel) : twoPlayer ? "Result" : fmt === "team" ? "Teams" : isSession ? "Races" : rules!.placementFrom === "score" ? "Total points" : "Finishing order"}>
          {fmt === "fastest_time" && <TimeInput label="Time" value={times[selected[0]!] ?? null} onChange={(v) => setTimes({ [selected[0]!]: v })} />}

          {(fmt === "highest_score" || fmt === "lowest_score") && (
            <NumberStepper label={scoreLabel} value={scores[selected[0]!] ?? null} onChange={(v) => setScores({ [selected[0]!]: v })} min={rules!.scoreMin} max={rules!.scoreMax} decimals={rules!.decimals} />
          )}

          {twoPlayer && selected.length === 2 && (
            <div className="flex flex-col gap-3">
              {fmt === "head_to_head" && (
                <div className="grid grid-cols-2 gap-3">
                  {selected.map((id) => (
                    <div key={id} className="flex flex-col gap-1.5">
                      <span className="truncate text-center text-sm text-fg-2">{players.get(id)!.name}</span>
                      <NumberStepper label={`${players.get(id)!.name} ${scoreLabel}`} value={scores[id] ?? null} onChange={(v) => setScores((s) => ({ ...s, [id]: v }))} min={rules!.scoreMin ?? 0} max={rules!.scoreMax} decimals={rules!.decimals} />
                    </div>
                  ))}
                </div>
              )}
              {(fmt === "outcome_only" || !rules!.scoreRequired) && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Winner">
                  {selected.map((id) => <Chip key={id} selected={winner === id} onClick={() => setWinner(winner === id ? null : id)}>{players.get(id)!.name} won</Chip>)}
                  {rules!.allowDraws && <Chip selected={winner === "draw"} onClick={() => setWinner(winner === "draw" ? null : "draw")}>Draw</Chip>}
                </div>
              )}
            </div>
          )}

          {fmt === "multiplayer_placement" && rules!.placementFrom === "score" && !isSession && (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-fg-3">Enter each player&apos;s total points. The order is worked out from the totals.</p>
              {selected.map((id) => (
                <div key={id} className="grid grid-cols-[1fr_11rem] items-center gap-3">
                  <span className="truncate text-sm">{players.get(id)!.name}</span>
                  <NumberStepper label={`${players.get(id)!.name} ${scoreLabel}`} value={scores[id] ?? null} onChange={(v) => setScores((s) => ({ ...s, [id]: v }))} min={rules!.scoreMin ?? 0} max={rules!.scoreMax} />
                </div>
              ))}
            </div>
          )}

          {fmt === "multiplayer_placement" && (rules!.placementFrom !== "score" || isSession) && (
            <div className="flex flex-col gap-4">
              {multiRace && <div className="label -mb-2">Race 1</div>}
              {isSession && <p className="-mb-2 text-xs text-fg-3">Set who finished where in each race. Whoever wins the most races takes the session, which counts as a head-to-head win. Each race also counts on its own Hot Seat race leaderboard.</p>}
              <PlacementList rows={order} onChange={setOrder} players={players} showAbsolute={raceRules!.trackAbsolutePosition}
                scoreLabel={!isSession && (rules!.scoreRequired || rules!.labels.score) ? scoreLabel : null} />
              {multiRace && extraRaces.map((race, i) => (
                <div key={race.key} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="label">Race {i + 2}</span>
                    <button type="button" onClick={() => setExtraRaces((rs) => rs.filter((r) => r.key !== race.key))} className="text-xs text-fg-3 hover:text-fg">Remove</button>
                  </div>
                  <PlacementList rows={syncRows(race.rows)} players={players} showAbsolute={raceRules!.trackAbsolutePosition}
                    scoreLabel={!isSession && (rules!.scoreRequired || rules!.labels.score) ? scoreLabel : null}
                    onChange={(rows) => setExtraRaces((rs) => rs.map((r) => (r.key === race.key ? { ...r, rows } : r)))} />
                </div>
              ))}
              {!options.tournamentMatchId && selected.length >= 2 && (
                <Button variant="default" onClick={() => setExtraRaces((rs) => [...rs, {
                  key: crypto.randomUUID(),
                  // Start from the previous race's order with positions cleared.
                  rows: syncRows(rs.length ? rs[rs.length - 1]!.rows : order).map((r) => ({ ...r, absolutePosition: null, score: null })),
                }])}>
                  + Add race{multiRace ? "" : " (several races in one go)"}
                </Button>
              )}
            </div>
          )}

          {fmt === "team" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                {selected.map((id) => (
                  <div key={id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm">{players.get(id)!.name}</span>
                    <div className="flex gap-1" role="group" aria-label={`${players.get(id)!.name} team`}>
                      {TEAM_NAMES.slice(0, rules!.maxTeams).map((t, i) => (
                        <Chip key={t} className="h-8 w-10 justify-center px-0" selected={(teams[id] ?? 0) === i} onClick={() => setTeams((x) => ({ ...x, [id]: i }))}>{t}</Chip>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[...new Set(Object.values(teams))].sort().map((t) => (
                  <div key={t} className="flex flex-col gap-1.5">
                    <span className="text-center text-sm text-fg-2">Team {TEAM_NAMES[t]}</span>
                    <NumberStepper label={`Team ${TEAM_NAMES[t]} ${scoreLabel}`} value={teamScores[t] ?? null} onChange={(v) => setTeamScores((s) => ({ ...s, [t]: v }))} min={rules!.scoreMin ?? 0} max={rules!.scoreMax} />
                  </div>
                ))}
              </div>
              {!rules!.scoreRequired && (
                <div className="flex flex-wrap gap-2">
                  {[...new Set(Object.values(teams))].sort().map((t) => <Chip key={t} selected={teamWinner === t} onClick={() => setTeamWinner(teamWinner === t ? null : t)}>Team {TEAM_NAMES[t]} won</Chip>)}
                  {rules!.allowDraws && <Chip selected={teamWinner === "draw"} onClick={() => setTeamWinner("draw")}>Draw</Chip>}
                </div>
              )}
            </div>
          )}
        </Section>
      )}

      {needsProof && (
        <Section label="Record photo">
          <p className="-mt-1 text-xs text-fg-3">
            {data.recordBests[category.id] == null ? "This is the first time on the board, so it sets the record." : "This sets or ties the house record."} Attach a photo of the result so others can verify it.
          </p>
          <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-line-strong bg-bg-2 p-3 hover:bg-hover">
            {photo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={photo.url} alt="Record photo" className="h-20 w-28 rounded object-cover" />
              : <span className="flex h-20 w-28 items-center justify-center rounded border border-line text-fg-3"><Camera size={22} /></span>}
            <span className="text-sm">{photo ? "Replace photo" : "Take or choose a photo"}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try { const blob = await compressImage(f); setPhoto({ blob, url: URL.createObjectURL(blob) }); setError(null); }
                catch { setError("That photo could not be read. Try a JPEG or PNG."); }
              }} />
          </label>
        </Section>
      )}

      {linkable.length > 0 && (
        <Section label="Includes earlier results">
          <p className="mb-2 text-xs text-fg-3">Link the individual results that make up this one so they are not rated twice.</p>
          <div className="flex flex-col gap-1">
            {linkable.map((l) => (
              <label key={l.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={children.includes(l.id)} onChange={(e) => setChildren((c) => (e.target.checked ? [...c, l.id] : c.filter((x) => x !== l.id)))} />
                {l.label}
              </label>
            ))}
          </div>
        </Section>
      )}

      <div>
        <button type="button" onClick={() => setShowMore((s) => !s)} className="text-[13px] text-fg-2 hover:text-fg">{showMore ? "Hide date and notes" : "Date and notes"}</button>
        {showMore && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-[13px] text-fg-2">Played at
              <input type="datetime-local" value={playedAt} max={maxPlayedAt} onChange={(e) => setPlayedAt(e.target.value)}
                className="h-10 rounded-md border border-line bg-bg-2 px-3 text-sm text-fg" />
              <span className="text-xs text-fg-3">Leave empty for now. Earlier dates rebuild history automatically.</span>
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] text-fg-2">Notes
              <Textarea value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
            </label>
          </div>
        )}
      </div>

      <div className="rounded-md border border-line bg-bg-2 px-3 py-2.5 text-sm" aria-live="polite">
        <span className="label mr-2">Preview</span>
        {multiRace
          ? raceError === -1
            ? <span className="num">{isSession ? `${sessionLeaders.length > 1 ? "Tied" : "Session"}: ${sessionLeaders.join(" & ")} · ` : ""}{races.length} race{races.length === 1 ? "" : "s"} · winners {raceWinners.join(", ")}</span>
            : <span className="text-fg-2">Race {raceError + 1}: {(raceResolutions[raceError] as { errors: string[] }).errors[0]}</span>
          : resolution == null ? <span className="text-fg-3">Select players</span> : resolution.ok ? preview(resolution, players, rules!.decimals) : <span className="text-fg-2">{resolution.errors[0]}</span>}
      </div>

      {data.verificationMode !== "none" && <p className="-mt-3 text-xs text-fg-3">Results need {data.verificationMode === "opponent" ? "an opponent's confirmation" : "administrator approval"} before they count.</p>}
      {!online && <p className="-mt-2 flex items-center gap-2 text-sm text-fg-2"><WifiOff size={14} />A connection is required to submit. Nothing has been saved.</p>}
      {error && <p role="alert" className="-mt-2 text-sm text-fg">{error}</p>}

      <div className="safe-bottom sticky bottom-0 -mx-5 grid grid-cols-2 gap-2 border-t border-line bg-surface px-5 pt-3">
        <Button size="lg" onClick={() => submit(true)} disabled={!canSubmit}>Submit and add another</Button>
        <Button size="lg" variant="primary" onClick={() => submit(false)} disabled={!canSubmit}>{pending ? "Saving…" : isSession ? `Submit session (${races.length} race${races.length === 1 ? "" : "s"})` : multiRace ? `Submit ${races.length} races` : "Submit"}</Button>
      </div>
    </div>
  );
}

function Section({ label, back, children }: { label: string; back?: () => void; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center gap-1">
        {back && <button type="button" onClick={back} aria-label="Back" className="-ml-1.5 rounded p-1 text-fg-3 hover:text-fg"><ChevronLeft size={16} /></button>}
        <h3 className="label">{label}</h3>
      </div>
      {children}
    </section>
  );
}

function preview(res: ReturnType<typeof resolveSubmission> | null, players: Map<string, { name: string }>, decimals: number): React.ReactNode {
  if (!res?.ok) return null;
  const ps = res.value.participants;
  const name = (id: string) => players.get(id)?.name ?? "?";
  if (ps.length === 1) {
    const p = ps[0]!;
    return <span className="num">{name(p.playerId)} · {p.timeMs != null ? formatTime(p.timeMs) : formatNumber(p.score, decimals)}</span>;
  }
  if (res.value.teams.length) {
    const t = [...res.value.teams].sort((a, b) => (a.placement ?? 0) - (b.placement ?? 0) || a.teamIndex - b.teamIndex);
    const label = (i: number) => ps.filter((p) => p.teamIndex === i).map((p) => name(p.playerId)).join(" & ");
    const score = t.every((x) => x.score != null) ? `, ${t.map((x) => formatNumber(x.score, decimals)).join("–")}` : "";
    return <span className={cn("num")}>{label(t[0]!.teamIndex)} {t[0]!.placement === t[1]!.placement ? "draw with" : "defeat"} {label(t[1]!.teamIndex)}{score}</span>;
  }
  const sorted = [...ps].sort((a, b) => a.placement! - b.placement!);
  if (ps.length === 2) {
    const [a, b] = sorted as [typeof ps[0], typeof ps[0]];
    const score = a.score != null && b.score != null ? `, ${formatNumber(a.score, decimals)}–${formatNumber(b.score, decimals)}` : "";
    return <span className="num">{name(a.playerId)} {a.placement === b.placement ? "draws with" : "defeats"} {name(b.playerId)}{score}</span>;
  }
  return <span className="num">{sorted.map((p) => `${ordinal(p.placement)} ${name(p.playerId)}`).join(" · ")}</span>;
}
