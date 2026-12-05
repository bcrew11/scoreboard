"use client";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/empty";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorState title="This page could not be loaded">
      <p>{error.message.includes("Supabase") ? error.message : "Check your connection and try again."}</p>
      <Button className="mt-3" onClick={reset}>Try again</Button>
    </ErrorState>
  );
}
