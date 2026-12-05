"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { signOut, updateProfile } from "@/lib/actions/settings";
import { getBrowserClient } from "@/lib/supabase/client";
import { Avatar } from "../ui/bits";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/fields";

const MAX = 2 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

export function ProfileForm({ playerId, name, avatarUrl }: { playerId: string | null; name: string; avatarUrl: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const upload = async (file: File) => {
    if (!playerId) return;
    if (!TYPES.includes(file.type) || file.size > MAX) { setMsg("Use a JPEG, PNG or WebP image under 2 MB."); return; }
    const path = `${playerId}/avatar-${Date.now()}.${file.type.split("/")[1]}`;
    const { error } = await getBrowserClient().storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
    if (error) { setMsg(error.message); return; }
    start(async () => { const r = await updateProfile(value, path); setMsg(r.ok ? "Photo updated." : r.error); router.refresh(); });
  };
  return (
    <div className="flex flex-col gap-4">
      {playerId ? (
        <>
          <div className="flex items-center gap-4">
            <Avatar name={value || "?"} url={avatarUrl} size={56} />
            <label className="cursor-pointer text-[13px] text-fg-2 hover:text-fg">Change photo<input type="file" accept={TYPES.join(",")} className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
          </div>
          <Field label="Display name" htmlFor="dn"><Input id="dn" value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} /></Field>
          <div className="flex items-center gap-2">
            <Button variant="primary" disabled={pending || value.trim() === name} onClick={() => start(async () => { const r = await updateProfile(value); setMsg(r.ok ? "Saved." : r.error); router.refresh(); })}>Save profile</Button>
            {msg && <span role="status" className="text-sm text-fg-2">{msg}</span>}
          </div>
        </>
      ) : <p className="text-sm text-fg-2">Your account is not linked to a player profile. An administrator can link it.</p>}
      <form action={async () => {
        await signOut();
        // Remove cached pages from this device so private data is not viewable offline after signing out.
        if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k);
        router.replace("/login");
        router.refresh();
      }}><Button type="submit" variant="ghost" className="-ml-3">Sign out</Button></form>
    </div>
  );
}
