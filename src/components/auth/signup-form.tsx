"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signup, type LoginState } from "@/lib/actions/auth";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/fields";

export function SignupForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signup, { error: null });
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Name" htmlFor="name" hint="How you appear in standings. You can change it later."><Input id="name" name="name" autoComplete="nickname" required maxLength={40} /></Field>
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required autoCapitalize="none" /></Field>
      <Field label="Password" htmlFor="password" hint="At least 10 characters."><Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} /></Field>
      {state.error && <p role="alert" className="text-sm">{state.error}</p>}
      <Button type="submit" variant="primary" size="lg" disabled={pending}>{pending ? "Creating account…" : "Create account"}</Button>
      <p className="text-center text-[13px] text-fg-2">An administrator approves new accounts before they can record results. <Link href="/login" className="text-fg underline-offset-4 hover:underline">Sign in</Link></p>
    </form>
  );
}
