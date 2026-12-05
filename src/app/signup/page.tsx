import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { getViewer } from "@/lib/data/viewer";

export const metadata = { title: "Create account" };

export default async function SignupPage() {
  if (await getViewer()) redirect("/");
  return <AuthShell title="Create account"><SignupForm /></AuthShell>;
}
