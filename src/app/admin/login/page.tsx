import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { getViewer } from "@/lib/data/viewer";

export const metadata = { title: "Administration sign in" };

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (viewer?.isAdmin) redirect(sp.next ?? "/admin");
  return (
    <AuthShell title="Administration">
      <LoginForm admin next={sp.next} notice={sp.error === "not-admin" || (viewer && !viewer.isAdmin) ? "Sign in with an administrator account." : null} />
    </AuthShell>
  );
}
