"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { useOnline } from "@/lib/hooks/use-online";
import { getBrowserClient } from "@/lib/supabase/client";

/**
 * Listens for committed changes to results (and related tables) and refreshes
 * the current server-rendered view. Derived statistics are recomputed from the
 * committed rows on refresh, so a half-processed result is never shown.
 */
export function RealtimeRefresher() {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<"ok" | "offline" | "reconnecting">("ok");
  const online = useOnline();
  const [loadedAt] = useState(() => new Date());

  useEffect(() => {
    const supabase = getBrowserClient();
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 400);
    };
    const channel = supabase
      .channel("scoreboard-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "results" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "tournaments" }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "activity_events" }, refresh)
      .subscribe((s: string) => {
        if (s === "SUBSCRIBED") setStatus((prev) => { if (prev !== "ok") refresh(); return "ok"; });
        else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") setStatus("reconnecting");
      });
    const offline = () => setStatus("offline");
    const online = () => { setStatus("reconnecting"); refresh(); };
    // Coming back to the app refreshes only after a real absence, not every tab switch.
    let hiddenAt = 0;
    const visible = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 60_000) refresh();
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", visible);
    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [router]);

  const shown = !online ? "offline" : status === "offline" ? "reconnecting" : status;
  if (shown === "ok") return null;
  return (
    <div role="status" className="fixed left-1/2 top-[calc(env(safe-area-inset-top)+8px)] z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-fg-2 shadow-[var(--shadow)]">
      <WifiOff size={13} />
      {shown === "offline"
        ? `Offline · showing data from ${loadedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
        : "Reconnecting to live updates…"}
    </div>
  );
}
