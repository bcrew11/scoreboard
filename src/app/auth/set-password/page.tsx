"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { getBrowserClient } from "@/lib/supabase/client";

export default function SetPasswordPage() {
  const router = useRouter();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  // An expired or invalid invitation arrives as #error_description=… in the URL.
  const [error, setError] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.hash.slice(1)).get("error_description")?.replace(/\+/g, " ") ?? null);
  const [pending, setPending] = useState(false);

  // Supabase's default invitation email lands here with the session in the URL
  // fragment (#access_token=…&refresh_token=…). Store it, then clear the URL.
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const access_token = hash.get("access_token"), refresh_token = hash.get("refresh_token");
    if (!access_token || !refresh_token) return;
    getBrowserClient().auth.setSession({ access_token, refresh_token }).then(({ error }: { error: unknown }) => {
      if (error) setError("This invitation link has expired. Ask an administrator to send a new one.");
      window.history.replaceState(null, "", window.location.pathname);
    });
  }, []);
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
