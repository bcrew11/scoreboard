"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createMyPlayer, signOut, updateProfile } from "@/lib/actions/settings";
import { getBrowserClient } from "@/lib/supabase/client";
import { Avatar } from "../ui/bits";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/fields";

const MAX = 2 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

export function ProfileForm({ playerId, name, avatarUrl, isMember, pending, requestedName }: {
  playerId: string | null; name: string; avatarUrl: string | null; isMember: boolean; pending: boolean; requestedName: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(name || requestedName || "");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const upload = async (file: File) => {
    if (!playerId) return;
    if (!TYPES.includes(file.type) || file.size > MAX) { setMsg("Use a JPEG, PNG or WebP image under 2 MB."); return; }
    const path = `${playerId}/avatar-${Date.now()}.${file.type.split("/")[1]}`;
    const { error } = await getBrowserClient().storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
    if (error) { setMsg(error.message); return; }
    start(async () => { const r = await updateProfile(value, path); setMsg(r.ok ? "Photo updated." : r.error); router.refresh(); });
  };

  if (pending) return <p className="text-sm text-fg-2">Your account is waiting for an administrator to approve it. Your name, <span className="text-fg">{requestedName ?? "not set"}</span>, can be changed once you are approved.</p>;

  if (!playerId) {
    return isMember ? (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-fg-2">You do not have a player profile yet. Create one to appear in standings and record your own results.</p>
        <Field label="Display name" htmlFor="dn"><Input id="dn" value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} /></Field>
        <div className="flex items-center gap-2">
          <Button variant="primary" disabled={busy || !value.trim()} onClick={() => start(async () => { const r = await createMyPlayer(value); setMsg(r.ok ? "Player profile created." : r.error); router.refresh(); })}>Create my player profile</Button>
          {msg && <span role="status" className="text-sm text-fg-2">{msg}</span>}
        </div>
      </div>
    ) : <p className="text-sm text-fg-2">This account is not linked to a player.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Avatar name={value || "?"} url={avatarUrl} size={56} />
        <label className="cursor-pointer text-[13px] text-fg-2 hover:text-fg">Change photo<input type="file" accept={TYPES.join(",")} className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
      </div>
      <Field label="Display name" htmlFor="dn" hint="Shown in standings, results and records."><Input id="dn" value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} /></Field>
      <div className="flex items-center gap-2">
        <Button variant="primary" disabled={busy || !value.trim() || value.trim() === name} onClick={() => start(async () => { const r = await updateProfile(value); setMsg(r.ok ? "Saved." : r.error); router.refresh(); })}>Save name</Button>
        {msg && <span role="status" className="text-sm text-fg-2">{msg}</span>}
      </div>
    </div>
  );
}

export function AccountForm({ email }: { email: string | null }) {
  const router = useRouter();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = async () => {
    if (a.length < 10) return setMsg("Use at least 10 characters.");
    if (a !== b) return setMsg("Passwords do not match.");
    setBusy(true);
    const { error } = await getBrowserClient().auth.updateUser({ password: a });
    setBusy(false);
    setMsg(error ? error.message : "Password changed.");
    if (!error) { setA(""); setB(""); }
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-fg-2">Signed in as <span className="text-fg">{email}</span>. You stay signed in on this device until you sign out.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="New password" htmlFor="np"><Input id="np" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></Field>
        <Field label="Confirm password" htmlFor="np2"><Input id="np2" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || !a} onClick={change}>Change password</Button>
        <form action={async () => {
          await signOut();
          // Remove cached pages from this device so private data is not viewable offline after signing out.
          if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k);
          router.replace("/");
          router.refresh();
        }}><Button type="submit" variant="ghost">Sign out</Button></form>
        {msg && <span role="status" className="text-sm text-fg-2">{msg}</span>}
      </div>
    </div>
  );
}
