"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { login, sendMagicLink, type LoginState } from "@/lib/actions/auth";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/fields";

export function LoginForm({ admin, next, notice }: { admin?: boolean; next?: string; notice?: string | null }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: null });
  const [linkState, linkAction, linkPending] = useActionState<LoginState, FormData>(sendMagicLink, { error: null });
  const [magic, setMagic] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      {notice && <p role="alert" className="rounded-md border border-line px-3 py-2 text-sm text-fg-2">{notice}</p>}
      {!magic ? (
        <form action={action} className="flex flex-col gap-4">
          {admin && <input type="hidden" name="admin" value="1" />}
          {next && <input type="hidden" name="next" value={next} />}
          <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required autoCapitalize="none" /></Field>
          <Field label="Password" htmlFor="password"><Input id="password" name="password" type="password" autoComplete="current-password" required minLength={8} /></Field>
          {state.error && <p role="alert" className="text-sm">{state.error}</p>}
          <Button type="submit" variant="primary" size="lg" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
        </form>
      ) : (
        <form action={linkAction} className="flex flex-col gap-4">
          <Field label="Email" htmlFor="email2"><Input id="email2" name="email" type="email" autoComplete="email" required autoCapitalize="none" /></Field>
          {linkState.error && <p role="status" className="text-sm text-fg-2">{linkState.error}</p>}
          <Button type="submit" variant="primary" size="lg" disabled={linkPending}>Email me a sign-in link</Button>
        </form>
      )}
      {!admin && <button type="button" onClick={() => setMagic((m) => !m)} className="text-[13px] text-fg-2 hover:text-fg">{magic ? "Use password instead" : "Sign in with an email link"}</button>}
      {!admin && <p className="text-center text-[13px] text-fg-2">New here? <Link href="/signup" className="text-fg underline-offset-4 hover:underline">Create an account</Link></p>}
    </div>
  );
}
