"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { CategoryRules } from "@/lib/domain/rules";
import { Sheet } from "../ui/sheet";
import { AddResultForm } from "./add-result-form";

export interface EntryCategory { id: string; gameId: string; slug: string; name: string; rules: CategoryRules; group: string | null; groupOrder: number }
export interface EntryGame { id: string; name: string; categories: EntryCategory[] }
export interface EntryPlayer { id: string; name: string; avatarUrl: string | null }
export interface LinkableResult { id: string; gameId: string; categoryId: string; playerIds: string[]; label: string }

export interface EntryData {
  userId: string;
  /** Current house best per category, for categories that require a photo of new records. */
  recordBests: Record<string, number | null>;
  games: EntryGame[];
  players: EntryPlayer[];
  myPlayerId: string | null;
  linkable: LinkableResult[];
  verificationMode: "none" | "opponent" | "admin";
}

export interface OpenOptions {
  categoryId?: string;
  playerIds?: string[];
  tournamentMatchId?: string;
  title?: string;
}

const Ctx = createContext<{ open: (o?: OpenOptions) => void; enabled: boolean }>({ open: () => undefined, enabled: false });
export const useAddResult = () => useContext(Ctx);

export function AddResultProvider({ data, children }: { data: EntryData | null; children: React.ReactNode }) {
  const [state, setState] = useState<{ open: boolean; options: OpenOptions; nonce: number }>({ open: false, options: {}, nonce: 0 });
  const open = useCallback((o: OpenOptions = {}) => data && setState((s) => ({ open: true, options: o, nonce: s.nonce + 1 })), [data]);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);

  // Desktop shortcut: N opens result entry.
  useEffect(() => {
    if (!data) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || t.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [data, open]);

  const value = useMemo(() => ({ open, enabled: Boolean(data) }), [open, data]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {data && (
        <Sheet open={state.open} onClose={close} title={state.options.title ?? "Add result"} wide>
          <AddResultForm key={state.nonce} data={data} options={state.options} onDone={close} />
        </Sheet>
      )}
    </Ctx.Provider>
  );
}
