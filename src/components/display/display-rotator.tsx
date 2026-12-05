"use client";
import { AnimatePresence, motion } from "motion/react";
import { Maximize, Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "../ui/cn";
import { Mark } from "../layout/wordmark";

export interface DisplayView { key: string; title: string; subtitle?: string; content: React.ReactNode }

/** Full-screen rotating views for a television. Sizes scale with the viewport for 1080p and 4K. */
export function DisplayRotator({ views, interval, rotate }: { views: DisplayView[]; interval: number; rotate: boolean }) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(rotate);
  const [clock, setClock] = useState("");
  useEffect(() => {
    if (!playing || views.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % views.length), interval * 1000);
    return () => clearInterval(t);
  }, [playing, views.length, interval]);
  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((x) => (x + 1) % views.length);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + views.length) % views.length);
      if (e.key === " ") setPlaying((p) => !p);
      if (e.key.toLowerCase() === "f") document.documentElement.requestFullscreen?.().catch(() => undefined);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [views.length]);
  const v = views[Math.min(i, views.length - 1)]!;
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg px-[3vw] py-[2.5vw] text-fg" style={{ fontSize: "clamp(14px, 1.15vw, 44px)" }}>
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-[0.8em]"><Mark size={28} /><span className="text-[1.3em] font-semibold tracking-tight">scoreboard</span></div>
        <div className="flex items-center gap-[1.2em] text-fg-2">
          <span className="num text-[1.2em]">{clock}</span>
          <button type="button" aria-label={playing ? "Pause rotation" : "Resume rotation"} onClick={() => setPlaying((p) => !p)} className="opacity-50 hover:opacity-100">{playing ? <Pause size={20} /> : <Play size={20} />}</button>
          <button type="button" aria-label="Full screen" onClick={() => document.documentElement.requestFullscreen?.().catch(() => undefined)} className="opacity-50 hover:opacity-100"><Maximize size={20} /></button>
        </div>
      </header>
      <AnimatePresence mode="wait">
        <motion.main key={v.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className="mt-[2vw] flex min-h-0 flex-1 flex-col">
          <h1 className="text-[2.4em] font-semibold tracking-tight">{v.title}</h1>
          {v.subtitle && <p className="mt-[0.2em] text-[1.1em] text-fg-2">{v.subtitle}</p>}
          <div className="mt-[1.5vw] min-h-0 flex-1">{v.content}</div>
        </motion.main>
      </AnimatePresence>
      <footer className="flex gap-[0.5em]">
        {views.map((x, k) => <button key={x.key} type="button" aria-label={x.title} onClick={() => setI(k)} className={cn("h-[4px] flex-1 rounded-full transition-colors", k === i ? "bg-fg" : "bg-line")} />)}
      </footer>
    </div>
  );
}
