"use client";
import { MotionConfig } from "motion/react";
import { useEffect } from "react";

export function Providers({ motion, children }: { motion: "system" | "reduce" | "full"; children: React.ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);
  return (
    <MotionConfig reducedMotion={motion === "reduce" ? "always" : motion === "full" ? "never" : "user"}>
      {children}
    </MotionConfig>
  );
}
