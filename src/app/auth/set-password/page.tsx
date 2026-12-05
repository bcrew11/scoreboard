"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { getBrowserClient } from "@/lib/supabase/client";

export default function SetPasswordPage() {
  const router = useRouter();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (a.length < 10) return setError("Use at least 10 characters.");
    if (a !== b) return setError("Passwords do not match.");
    setPending(true);
    const { error } = await getBrowserClient().auth.updateUser({ password: a });
    setPending(false);
    if (error) return setError(error.message);
    router.replace("/");
  };
  return (
    <AuthShell title="Set your password">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="New password" htmlFor="p1"><Input id="p1" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></Field>
        <Field label="Confirm password" htmlFor="p2"><Input id="p2" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm">{error}</p>}
        <Button type="submit" variant="primary" size="lg" disabled={pending}>Continue</Button>
      </form>
    </AuthShell>
  );
}
