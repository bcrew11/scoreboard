/**
 * Tournaments.
 *
 * A tournament stores a fixed skeleton of match slots. Each slot says where its
 * two participants come from (a seed, or the winner/loser of another slot).
 * Who actually occupies each slot is never stored: it is resolved from the
 * official results linked to the slots. Correcting or voiding a result
 * therefore re-resolves the whole bracket consistently, and a tournament match
 * is a single ordinary result, so it can never be counted twice.
 */

export type TournamentFormat = "single_elimination" | "double_elimination" | "round_robin";
export type Bracket = "W" | "L" | "GF" | "RR";

export type SlotSource =
  | { type: "seed"; seed: number }
  | { type: "winner"; match: string }
  | { type: "loser"; match: string };

export interface MatchSlot {
  key: string;
  bracket: Bracket;
  round: number;
  index: number;
  a: SlotSource;
  b: SlotSource;
  /** Grand-final reset: played only if the losers-bracket side wins the grand final. */
  resetOf?: string;
}

/** Standard bracket seed order: 1 v 16, 8 v 9, 5 v 12, ... */
export function seedOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const n = order.length * 2 + 1;
    order = order.flatMap((s) => [s, n - s]);
  }
  return order;
}

const nextPow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

function winnersBracket(n: number, bracket: Bracket = "W"): MatchSlot[] {
  const size = nextPow2(n);
  const order = seedOrder(size);
  const rounds = Math.log2(size);
  const slots: MatchSlot[] = [];
  for (let i = 0; i < size / 2; i++)
    slots.push({ key: `${bracket}1-${i}`, bracket, round: 1, index: i, a: { type: "seed", seed: order[2 * i]! }, b: { type: "seed", seed: order[2 * i + 1]! } });
  for (let r = 2; r <= rounds; r++)
    for (let i = 0; i < size / 2 ** r; i++)
      slots.push({ key: `${bracket}${r}-${i}`, bracket, round: r, index: i, a: { type: "winner", match: `${bracket}${r - 1}-${2 * i}` }, b: { type: "winner", match: `${bracket}${r - 1}-${2 * i + 1}` } });
  return slots;
}

export function generateSkeleton(format: TournamentFormat, participantCount: number, grandFinalReset = true): MatchSlot[] {
  if (participantCount < 2) throw new Error("A tournament needs at least two participants.");
  if (format === "single_elimination") return winnersBracket(participantCount);
  if (format === "round_robin") {
    // Circle method; seeds are fixed into pairings, so this is deterministic.
    const n = participantCount % 2 === 0 ? participantCount : participantCount + 1;
    const ring = Array.from({ length: n }, (_, i) => i + 1);
    const slots: MatchSlot[] = [];
    for (let r = 0; r < n - 1; r++) {
      let idx = 0;
      for (let i = 0; i < n / 2; i++) {
        const a = ring[i]!, b = ring[n - 1 - i]!;
        if (a <= participantCount && b <= participantCount)
          slots.push({ key: `RR${r + 1}-${idx}`, bracket: "RR", round: r + 1, index: idx++, a: { type: "seed", seed: Math.min(a, b) }, b: { type: "seed", seed: Math.max(a, b) } });
      }
      ring.splice(1, 0, ring.pop()!);
    }
    return slots;
  }
  // Double elimination.
  const wb = winnersBracket(participantCount);
  const size = nextPow2(participantCount);
  const k = Math.log2(size);
  const lb: MatchSlot[] = [];
  let lbChampion: SlotSource;
  if (k === 1) {
    lbChampion = { type: "loser", match: "W1-0" };
  } else {
    for (let i = 0; i < size / 4; i++)
      lb.push({ key: `L1-${i}`, bracket: "L", round: 1, index: i, a: { type: "loser", match: `W1-${2 * i}` }, b: { type: "loser", match: `W1-${2 * i + 1}` } });
    for (let m = 1; m <= k - 1; m++) {
      const count = size / 2 ** (m + 1);
      const dropRound = 2 * m;
      if (m >= 2) {
        const r = 2 * m - 1;
        for (let i = 0; i < count; i++)
          lb.push({ key: `L${r}-${i}`, bracket: "L", round: r, index: i, a: { type: "winner", match: `L${r - 1}-${2 * i}` }, b: { type: "winner", match: `L${r - 1}-${2 * i + 1}` } });
      }
      for (let i = 0; i < count; i++)
        lb.push({
          key: `L${dropRound}-${i}`, bracket: "L", round: dropRound, index: i,
          a: { type: "winner", match: `L${dropRound - 1}-${i}` },
          // Reverse order of drop-ins to reduce immediate rematches.
          b: { type: "loser", match: `W${m + 1}-${count - 1 - i}` },
        });
    }
    lbChampion = { type: "winner", match: `L${2 * (k - 1)}-0` };
  }
  const gf: MatchSlot = { key: "GF1-0", bracket: "GF", round: 1, index: 0, a: { type: "winner", match: `W${k}-0` }, b: lbChampion };
  const slots = [...wb, ...lb, gf];
  if (grandFinalReset) slots.push({ key: "GF2-0", bracket: "GF", round: 2, index: 0, a: gf.a, b: gf.b, resetOf: "GF1-0" });
  return slots;
}

/**
 * Games linked to each slot, from official results only. A game counts toward a
 * series only when both of its players are the slot's current occupants, so a
 * correction earlier in the bracket never carries a stale result forward.
 */
export interface SeriesGame {
  resultId: string;
  players: string[];
  winner: string | null;
}
export type SeriesWins = Map<string, SeriesGame[]>;

export const BYE = "__bye__";

/** Order slots so every slot comes after the slots it depends on. */
export function topoSort(slots: MatchSlot[]): MatchSlot[] {
  const byKey = new Map(slots.map((s) => [s.key, s]));
  const done = new Set<string>();
  const out: MatchSlot[] = [];
  const visit = (s: MatchSlot, stack: Set<string>) => {
    if (done.has(s.key)) return;
    if (stack.has(s.key)) throw new Error("Bracket has a cycle");
    stack.add(s.key);
    const deps = [s.a, s.b].flatMap((src) => (src.type === "seed" ? [] : [src.match]));
    if (s.resetOf) deps.push(s.resetOf);
    for (const d of deps) { const dep = byKey.get(d); if (dep) visit(dep, stack); }
    stack.delete(s.key);
    done.add(s.key);
    out.push(s);
  };
  for (const s of slots) visit(s, new Set());
  return out;
}

export interface ResolvedMatch {
  slot: MatchSlot;
  playerA: string | null; // null = not yet determined; BYE = bye
  playerB: string | null;
  winsA: number;
  winsB: number;
  winner: string | null;
  loser: string | null;
  status: "waiting" | "ready" | "in_progress" | "complete" | "bye" | "not_needed";
  /** Linked results whose players no longer match this slot (needs administrator review). */
  staleResultIds: string[];
}

export function winsNeeded(bestOf: number) {
  return Math.floor(bestOf / 2) + 1;
}

export function resolveBracket(slots: MatchSlot[], seeds: Map<number, string>, series: SeriesWins, bestOf = 1): Map<string, ResolvedMatch> {
  const out = new Map<string, ResolvedMatch>();
  const need = winsNeeded(bestOf);
  const src = (s: SlotSource): string | null => {
    if (s.type === "seed") return seeds.get(s.seed) ?? BYE;
    const m = out.get(s.match);
    if (!m) return null;
    if (m.status === "bye") return s.type === "winner" ? m.winner : BYE;
    return s.type === "winner" ? m.winner : m.loser;
  };
  for (const slot of slots) {
    const a = src(slot.a), b = src(slot.b);
    const r: ResolvedMatch = { slot, playerA: a, playerB: b, winsA: 0, winsB: 0, winner: null, loser: null, status: "waiting", staleResultIds: [] };
    if (slot.resetOf) {
      const gf = out.get(slot.resetOf);
      if (gf?.status === "complete" && gf.winner === gf.playerA) { r.status = "not_needed"; out.set(slot.key, r); continue; }
      if (gf?.status !== "complete") { out.set(slot.key, r); continue; }
    }
    for (const g of a === null || b === null ? series.get(slot.key) ?? [] : []) r.staleResultIds.push(g.resultId);
    if (a === BYE || b === BYE) {
      r.status = "bye";
      r.winner = a === BYE ? (b === BYE ? BYE : b) : a;
      r.loser = BYE;
      if (r.winner === null) r.status = "waiting";
    } else if (a && b) {
      for (const g of series.get(slot.key) ?? []) {
        if (!(g.players.includes(a) && g.players.includes(b))) { r.staleResultIds.push(g.resultId); continue; }
        if (g.winner === a) r.winsA++;
        else if (g.winner === b) r.winsB++;
      }
      if (r.winsA >= need || r.winsB >= need) {
        r.status = "complete";
        r.winner = r.winsA >= need ? a : b;
        r.loser = r.winner === a ? b : a;
      } else r.status = r.winsA + r.winsB > 0 ? "in_progress" : "ready";
    }
    out.set(slot.key, r);
  }
  return out;
}

export function champion(format: TournamentFormat, resolved: Map<string, ResolvedMatch>): string | null {
  if (format === "round_robin") return null; // decided by round-robin standings
  if (format === "double_elimination") {
    const gf = resolved.get("GF1-0");
    const reset = resolved.get("GF2-0");
    if (gf?.status !== "complete") return null;
    if (gf.winner === gf.playerA || !reset) return gf.winner;
    return reset.status === "complete" ? reset.winner : null;
  }
  let finalSlot: ResolvedMatch | undefined;
  for (const m of resolved.values()) if (m.slot.bracket === "W" && (!finalSlot || m.slot.round > finalSlot.slot.round)) finalSlot = m;
  return finalSlot && (finalSlot.status === "complete" || finalSlot.status === "bye") && finalSlot.winner !== BYE ? finalSlot.winner : null;
}

export interface RoundRobinRow {
  playerId: string;
  played: number;
  wins: number;
  losses: number;
  gameWins: number;
  gameLosses: number;
  rank: number;
}

/** Round-robin standings: match wins, then head-to-head among tied players, then game differential, then seed. */
export function roundRobinStandings(resolved: Map<string, ResolvedMatch>, seeds: Map<number, string>): RoundRobinRow[] {
  const rows = new Map<string, RoundRobinRow>();
  const seedOf = new Map([...seeds.entries()].map(([s, p]) => [p, s]));
  for (const p of seeds.values()) rows.set(p, { playerId: p, played: 0, wins: 0, losses: 0, gameWins: 0, gameLosses: 0, rank: 0 });
  const beat = new Set<string>();
  for (const m of resolved.values()) {
    if (m.slot.bracket !== "RR" || !m.playerA || !m.playerB) continue;
    const a = rows.get(m.playerA), b = rows.get(m.playerB);
    if (!a || !b) continue;
    a.gameWins += m.winsA; a.gameLosses += m.winsB; b.gameWins += m.winsB; b.gameLosses += m.winsA;
    if (m.status === "complete") {
      a.played++; b.played++;
      const w = m.winner === a.playerId ? a : b, l = w === a ? b : a;
      w.wins++; l.losses++;
      beat.add(`${w.playerId}>${l.playerId}`);
    }
  }
  const list = [...rows.values()].sort((x, y) => {
    if (y.wins !== x.wins) return y.wins - x.wins;
    if (beat.has(`${x.playerId}>${y.playerId}`)) return -1;
    if (beat.has(`${y.playerId}>${x.playerId}`)) return 1;
    const dx = x.gameWins - x.gameLosses, dy = y.gameWins - y.gameLosses;
    if (dy !== dx) return dy - dx;
    return (seedOf.get(x.playerId) ?? 0) - (seedOf.get(y.playerId) ?? 0);
  });
  list.forEach((r, i) => (r.rank = i + 1));
  return list;
}

export function roundRobinComplete(resolved: Map<string, ResolvedMatch>): boolean {
  return [...resolved.values()].every((m) => m.slot.bracket !== "RR" || m.status === "complete");
}

/** Final placements for elimination formats: champion, runner-up, then by elimination depth. */
export function eliminationPlacements(format: TournamentFormat, resolved: Map<string, ResolvedMatch>, seeds: Map<number, string>) {
  const champ = champion(format, resolved);
  const lastLoss = new Map<string, number>();
  let order = 0;
  for (const m of resolved.values()) {
    order++;
    if (m.status === "complete" && m.loser && m.loser !== BYE) {
      const eliminated = format === "single_elimination" || m.slot.bracket !== "W";
      if (eliminated) lastLoss.set(m.loser, order);
    }
  }
  const ranked = [...seeds.values()]
    .map((p) => ({ playerId: p, depth: p === champ ? Infinity : lastLoss.get(p) ?? (champ === null ? 1e12 : -1) }))
    .sort((a, b) => b.depth - a.depth);
  let place = 0;
  return ranked.map((r, i) => {
    if (i === 0 || r.depth !== ranked[i - 1]!.depth) place = i + 1;
    return { playerId: r.playerId, place: r.depth === 1e12 ? null : place };
  });
}

/** Deterministic PRNG for reproducible random seeding. */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedPlayers(
  method: "manual" | "random" | "rating",
  playerIds: string[],
  opts: { randomSeed?: number; ratings?: Map<string, number> } = {},
): string[] {
  if (method === "manual") return [...playerIds];
  if (method === "rating") {
    const r = opts.ratings ?? new Map();
    return [...playerIds].sort((a, b) => (r.get(b) ?? 1500) - (r.get(a) ?? 1500) || (a < b ? -1 : 1));
  }
  const rand = mulberry32(opts.randomSeed ?? 1);
  const arr = [...playerIds].sort();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}
