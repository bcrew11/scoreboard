"use client";
import { Reorder, useDragControls } from "motion/react";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { ordinal } from "@/lib/domain/format";
import type { EntryPlayer } from "./add-result-context";

export interface PlacementRow { playerId: string; absolutePosition: number | null; score: number | null }

function Item({ row, index, count, player, move, showAbsolute, scoreLabel, onChange }: {
  row: PlacementRow; index: number; count: number; player: EntryPlayer; move: (from: number, to: number) => void;
  showAbsolute: boolean; scoreLabel: string | null; onChange: (r: PlacementRow) => void;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={row} dragListener={false} dragControls={controls} className="flex items-center gap-2 rounded-md border border-line bg-surface px-2 py-1.5">
      <button type="button" aria-label="Drag to reorder" onPointerDown={(e) => controls.start(e)} className="touch-none cursor-grab p-1 text-fg-3 active:cursor-grabbing"><GripVertical size={16} /></button>
      <span className="num w-8 text-sm font-semibold text-fg-2">{ordinal(index + 1)}</span>
      <span className="min-w-0 flex-1 truncate text-sm">{player.name}</span>
      {showAbsolute && (
        <label className="flex items-center gap-1 text-xs text-fg-3">
          <span className="hidden sm:inline">In-game</span>
          <input inputMode="numeric" aria-label={`${player.name} in-game position`} value={row.absolutePosition ?? ""} placeholder="#"
            onChange={(e) => onChange({ ...row, absolutePosition: e.target.value ? Number(e.target.value) || null : null })}
            className="num h-8 w-12 rounded border border-line bg-bg-2 text-center text-sm text-fg focus:outline-none" />
        </label>
      )}
      {scoreLabel && (
        <input inputMode="numeric" aria-label={`${player.name} ${scoreLabel}`} value={row.score ?? ""} placeholder={scoreLabel}
          onChange={(e) => onChange({ ...row, score: e.target.value === "" ? null : Number(e.target.value) })}
          className="num h-8 w-16 rounded border border-line bg-bg-2 text-center text-sm focus:outline-none" />
      )}
      <div className="flex flex-col">
        <button type="button" aria-label={`Move ${player.name} up`} disabled={index === 0} onClick={() => move(index, index - 1)} className="px-1 text-fg-3 hover:text-fg disabled:opacity-30"><ChevronUp size={14} /></button>
        <button type="button" aria-label={`Move ${player.name} down`} disabled={index === count - 1} onClick={() => move(index, index + 1)} className="px-1 text-fg-3 hover:text-fg disabled:opacity-30"><ChevronDown size={14} /></button>
      </div>
    </Reorder.Item>
  );
}

/** Finishing order: drag to reorder, or use the arrow buttons (keyboard and screen-reader friendly). */
export function PlacementList({ rows, onChange, players, showAbsolute, scoreLabel }: {
  rows: PlacementRow[]; onChange: (rows: PlacementRow[]) => void; players: Map<string, EntryPlayer>; showAbsolute: boolean; scoreLabel: string | null;
}) {
  const move = (from: number, to: number) => {
    const next = [...rows];
    const [r] = next.splice(from, 1);
    next.splice(to, 0, r!);
    onChange(next);
  };
  return (
    <Reorder.Group axis="y" values={rows} onReorder={onChange} className="flex flex-col gap-1.5">
      {rows.map((r, i) => (
        <Item key={r.playerId} row={r} index={i} count={rows.length} player={players.get(r.playerId)!} move={move} showAbsolute={showAbsolute} scoreLabel={scoreLabel}
          onChange={(nr) => onChange(rows.map((x) => (x.playerId === nr.playerId ? nr : x)))} />
      ))}
    </Reorder.Group>
  );
}
