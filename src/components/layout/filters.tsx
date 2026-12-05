import type { Dataset } from "@/lib/domain/engine";
import { FilterBar } from "./filter-bar";

/** Server wrapper that feeds the filter bar its options. */
export function Filters({ d, show }: { d: Dataset; show?: ("range" | "game" | "category" | "player")[] }) {
  const games = d.games.filter((g) => !g.archived || d.results.some((r) => r.gameId === g.id));
  return (
    <FilterBar
      show={show}
      games={games.map((g) => ({ value: g.slug, label: g.name }))}
      categories={d.categories.map((c) => ({ value: c.id, label: c.name, game: d.games.find((g) => g.id === c.gameId)?.slug ?? "" }))}
      players={d.players.filter((p) => !p.archived).map((p) => ({ value: p.slug, label: p.displayName }))}
      seasons={[...d.seasons].reverse().map((s) => ({ value: s.id, label: s.name }))}
    />
  );
}
