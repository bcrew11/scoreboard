import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { getViewer } from "@/lib/data/viewer";

export const metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  "no-access": "Your account does not have access. Ask an administrator for an invitation.",
  "link-expired": "That link has expired. Request a new one.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (viewer?.canView && !sp.error) redirect(sp.next ?? "/");
  return <AuthShell title="Sign in"><LoginForm next={sp.next} notice={sp.error ? NOTICES[sp.error] ?? null : null} /></AuthShell>;
}
